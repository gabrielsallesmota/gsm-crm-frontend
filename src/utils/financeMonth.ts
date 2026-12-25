// A tela "Mês": lançamentos + faturas de cartão agrupados. Funções puras (rodam no Node, sem Vite).
// Regra: compra de cartão aparece SÓ dentro da fatura — nunca se soma compra e fatura.
import type { CardOverview, FinAccount, FinCategory, FinEntry, FinTransfer, InvoiceSummary } from "../types/finance.ts";

export type MonthGroupKey = "overdue" | "payable" | "receivable" | "paid" | "received";

export type MonthRow =
  | { type: "entry"; id: string; date: string; entry: FinEntry }
  | { type: "invoice"; id: string; date: string; card: CardOverview; invoice: InvoiceSummary };

export type GroupBy = "status" | "category" | "account" | "date";
export type KindFilter = "" | "expense" | "income";

export interface MonthGroup {
  key: string;
  label: string;
  tone: "danger" | "warn" | "ok" | "neutral";
  rows: MonthRow[];
  totalCents: number;
}

export const MONTH_GROUP_LABEL: Record<MonthGroupKey, string> = {
  overdue: "Vencidas",
  payable: "A pagar",
  receivable: "A receber",
  paid: "Pagas",
  received: "Recebidas",
};

const GROUP_TONE: Record<MonthGroupKey, MonthGroup["tone"]> = {
  overdue: "danger",
  payable: "warn",
  receivable: "ok",
  paid: "neutral",
  received: "neutral",
};

export const rowDate = (e: FinEntry): string => e.dueDate ?? e.entryDate;

/**
 * O que entra no mês: vence nele. No mês corrente, também o que ficou vencido para trás.
 * O corte é aqui porque o filtro de datas da API usa a data do LANÇAMENTO, não o vencimento.
 */
export const entriesOfMonth = (entries: FinEntry[], month: string, isCurrent: boolean): FinEntry[] =>
  entries.filter((e) => {
    const date = rowDate(e);
    if (date.startsWith(month)) return true;
    return isCurrent && date < month && !e.paidAt && e.status === "overdue";
  });

/** Monta as linhas: entradas fora do cartão + uma linha por fatura. */
export function monthRows(
  entries: FinEntry[],
  invoices: { card: CardOverview; invoice: InvoiceSummary }[],
): MonthRow[] {
  const rows: MonthRow[] = entries
    .filter((e) => !e.invoiceRef)
    .map((e) => ({ type: "entry", id: e.id, date: rowDate(e), entry: e }));
  for (const { card, invoice } of invoices) {
    rows.push({
      type: "invoice",
      id: `inv:${card.account.id}:${invoice.ref}`,
      date: invoice.dueDate,
      card,
      invoice,
    });
  }
  return rows.sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
}

export function groupOf(row: MonthRow): MonthGroupKey {
  if (row.type === "invoice") {
    if (row.invoice.status === "paid") return "paid";
    return row.invoice.status === "overdue" ? "overdue" : "payable";
  }
  const e = row.entry;
  if (e.paidAt) return e.kind === "income" ? "received" : "paid";
  if (e.kind === "income") return "receivable";
  return e.status === "overdue" ? "overdue" : "payable";
}

export const rowKind = (row: MonthRow): "income" | "expense" =>
  row.type === "entry" ? row.entry.kind : "expense";

/** O valor que a linha representa: o que falta da fatura em aberto; o total quando paga. */
export function rowAmount(row: MonthRow): number {
  if (row.type === "entry") return row.entry.amountCents;
  return row.invoice.status === "paid" ? row.invoice.total : row.invoice.remaining;
}

export const rowIsOpen = (row: MonthRow): boolean => {
  const g = groupOf(row);
  return g === "overdue" || g === "payable" || g === "receivable";
};

export interface RowNames {
  categories: Map<string, FinCategory>;
  accounts: Map<string, FinAccount>;
}

export const rowDescription = (row: MonthRow): string =>
  row.type === "entry"
    ? row.entry.description
    : `Fatura ${row.card.account.name} · ${row.invoice.count} ${row.invoice.count === 1 ? "compra" : "compras"}`;

export function rowCategory(row: MonthRow, names: RowNames): string {
  if (row.type === "invoice") return "Cartão";
  const id = row.entry.categoryId;
  return id ? (names.categories.get(id)?.name ?? "—") : "Sem categoria";
}

export function rowAccount(row: MonthRow, names: RowNames): string {
  const id = row.type === "entry" ? row.entry.accountId : row.card.account.payerAccountId;
  if (id) return names.accounts.get(id)?.name ?? "—";
  return row.type === "invoice" ? row.card.account.name : "Sem conta";
}

export type SortBy = "date" | "amount-desc" | "amount-asc" | "name";

/** Ordem das linhas dentro de cada grupo; empate fica pelo vencimento. */
export function sortRows(rows: MonthRow[], by: SortBy): MonthRow[] {
  const byDate = (a: MonthRow, b: MonthRow) => a.date.localeCompare(b.date);
  return [...rows].sort((a, b) => {
    if (by === "amount-desc") return rowAmount(b) - rowAmount(a) || byDate(a, b);
    if (by === "amount-asc") return rowAmount(a) - rowAmount(b) || byDate(a, b);
    if (by === "name") return rowDescription(a).localeCompare(rowDescription(b), "pt-BR") || byDate(a, b);
    return byDate(a, b);
  });
}

/** "Vencidas", "A pagar"…, ou por categoria / conta / dia. */
export function groupRows(rows: MonthRow[], by: GroupBy, names: RowNames): MonthGroup[] {
  const groups = new Map<string, MonthGroup>();
  for (const row of rows) {
    const status = groupOf(row);
    const key =
      by === "status"
        ? status
        : by === "category"
          ? rowCategory(row, names)
          : by === "account"
            ? rowAccount(row, names)
            : row.date;
    const group = groups.get(key) ?? {
      key,
      label:
        by === "status"
          ? MONTH_GROUP_LABEL[status]
          : by === "date"
            ? `${row.date.slice(8, 10)}/${row.date.slice(5, 7)}`
            : key,
      tone: by === "status" ? GROUP_TONE[status] : "neutral",
      rows: [],
      totalCents: 0,
    };
    group.rows.push(row);
    // Fora do agrupamento por situação, receitas e despesas se compensam no subtotal.
    group.totalCents += by === "status" || rowKind(row) === "income" ? rowAmount(row) : -rowAmount(row);
    groups.set(key, group);
  }
  const order: string[] = ["overdue", "payable", "receivable", "paid", "received"];
  return [...groups.values()].sort((a, b) =>
    by === "status"
      ? order.indexOf(a.key) - order.indexOf(b.key)
      : a.key.localeCompare(b.key, "pt-BR"),
  );
}

export interface MonthSums {
  payableCents: number;
  overdueCents: number;
  receivableCents: number;
  receivableCount: number;
}

export function monthSums(rows: MonthRow[]): MonthSums {
  const sums: MonthSums = { payableCents: 0, overdueCents: 0, receivableCents: 0, receivableCount: 0 };
  for (const row of rows) {
    const g = groupOf(row);
    if (g === "overdue" || g === "payable") sums.payableCents += rowAmount(row);
    if (g === "overdue") sums.overdueCents += rowAmount(row);
    if (g === "receivable") {
      sums.receivableCents += rowAmount(row);
      sums.receivableCount += 1;
    }
  }
  return sums;
}

/**
 * Sobra de UM perfil no mês, pelo vencimento (a mesma base da lista e das regras): entradas menos
 * saídas, com a fatura no mês em que vence. Transferência entre perfis conta; dentro do perfil, não.
 */
export function profileResult(
  rows: MonthRow[],
  transfers: FinTransfer[],
  profileId: string,
  month: string,
): number {
  let cents = 0;
  for (const row of rows) {
    const owner = row.type === "entry" ? row.entry.profileId : row.card.account.profileId;
    if (owner !== profileId || !row.date.startsWith(month)) continue;
    if (row.type === "invoice") cents -= row.invoice.total;
    else cents += row.entry.kind === "income" ? row.entry.amountCents : -row.entry.amountCents;
  }
  for (const t of transfers) {
    if (t.fromProfileId === t.toProfileId) continue;
    if (t.toProfileId === profileId) cents += t.amountCents;
    if (t.fromProfileId === profileId) cents -= t.amountCents;
  }
  return cents;
}

export function monthRange(month: string): { from: string; to: string } {
  const [y, m] = month.split("-").map(Number);
  const last = new Date(y ?? 1970, m ?? 1, 0).getDate();
  return { from: `${month}-01`, to: `${month}-${String(last).padStart(2, "0")}` };
}

export function previousDay(iso: string): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

/** "12/05" a partir de "2031-05-12". */
export const dayMonth = (iso: string): string => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

/** Dias de `from` até `to` (negativo se `to` já passou). */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000);
}

const MONTHS = [
  "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
  "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro",
];
export const monthName = (month: string): string => MONTHS[Number(month.slice(5, 7)) - 1] ?? "?";
/** "Dezembro 2026". */
export const monthHeading = (month: string): string => `${monthName(month)} ${month.slice(0, 4)}`;
