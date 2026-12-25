import { useMemo, useState } from "react";
import type { CardOverview, FinAccount, FinCategory, FinEntry, FinProfile, InvoiceSummary } from "../../types/finance";
import { Button } from "../common/Button";
import { EmptyState } from "../common/EmptyState";
import { Modal } from "../common/Modal";
import { SkeletonRows } from "../common/Skeleton";
import { useAsyncResource } from "../../hooks/useAsyncResource";
import { useInvoice } from "../../hooks/useFinance";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import { listAllEntries, useMonthData } from "../../hooks/useMonthData";
import { useToast } from "../../hooks/useToast";
import { financeService } from "../../services/FinanceService";
import { currentMonth, formatCents, todayIso } from "../../utils/finance";
import {
  dayMonth,
  groupRows,
  monthName,
  monthRange,
  monthRows,
  monthSums,
  profileResult,
  sortRows,
  type SortBy,
  rowAccount,
  rowAmount,
  rowCategory,
  rowDescription,
  rowIsOpen,
  rowKind,
  type GroupBy,
  type KindFilter,
  type MonthRow,
  type RowNames,
} from "../../utils/financeMonth";
import { EntrySheets } from "./EntrySheets";
import { ExportCsvModal } from "./ExportCsvModal";
import { InvoicePaySheet } from "./InvoicePaySheet";
import form from "../common/Form.module.css";
import styles from "./Finance.module.css";

const KINDS: [KindFilter, string][] = [
  ["", "Tudo"],
  ["expense", "Despesas"],
  ["income", "Receitas"],
];

const signed = (kind: "income" | "expense", cents: number) =>
  `${kind === "income" ? "+" : "−"} ${formatCents(cents)}`;

/** Status da linha, em palavras e cor. */
function statusOf(row: MonthRow): [string, string] {
  if (row.type === "invoice") {
    const s = row.invoice.status;
    if (s === "paid") return ["Paga", styles.badgeOk!];
    if (s === "overdue") return ["Vencida", styles.badgeDanger!];
    return [s === "partial" ? "Em parte" : s === "open" ? "Aberta" : "A vencer", styles.badgeWarn!];
  }
  const e = row.entry;
  if (!e.confirmed) return ["A aprovar", styles.badgeWarn!];
  if (e.paymentState === "scheduled") return ["Agendada", styles.badgeWarn!];
  if (e.paidAt) return [e.kind === "income" ? "Recebida" : "Paga", styles.badgeOk!];
  if (e.status === "overdue") return [e.kind === "income" ? "Atrasada" : "Vencida", styles.badgeDanger!];
  return ["A vencer", styles.badgeWarn!];
}

interface Filters {
  status: "" | "paid" | "pending" | "overdue";
  categoryId: string;
  accountId: string;
  tag: string;
  all: boolean;
}

const NO_FILTERS: Filters = { status: "", categoryId: "", accountId: "", tag: "", all: false };

/** A tela principal: tudo o que entra e sai no mês, com edição e baixa a um toque. */
export function MonthView({
  month,
  profileId,
  version,
  categories,
  accounts,
  profiles,
  accountFilter = "",
  onClearAccount,
  onChanged,
  onNewEntry,
  onOpen,
}: {
  month: string;
  profileId: string | undefined;
  version: number;
  categories: FinCategory[];
  accounts: FinAccount[];
  profiles: FinProfile[];
  /** "Ver lançamentos" de uma conta. */
  accountFilter?: string;
  onClearAccount: () => void;
  onChanged: () => void;
  onNewEntry: () => void;
  onOpen: (tab: "regras" | "mais" | "planejamento") => void;
}) {
  const { toast, toastError } = useToast();
  const data = useMonthData(month, profileId, version);
  const [kind, setKind] = useState<KindFilter>("");
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [showFilters, setShowFilters] = useState(false);
  const [showSearch, setShowSearch] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const [groupBy, setGroupBy] = useState<GroupBy>("status");
  const [sortBy, setSortBy] = useState<SortBy>("date");
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [open, setOpen] = useState<{ entry: FinEntry; start: "edit" | "pay" } | null>(null);
  const [paying, setPaying] = useState<{ card: CardOverview; invoice: InvoiceSummary } | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<{ title: string; message: string; retry: () => void } | null>(null);
  const [undo, setUndo] = useState<string[]>([]);

  const allEntries = useAsyncResource(
    () => (filters.all ? listAllEntries(profileId ? { profileId } : {}) : Promise.resolve([])),
    [filters.all, profileId, version],
  );
  const names: RowNames = useMemo(
    () => ({
      categories: new Map(categories.map((c) => [c.id, c])),
      accounts: new Map(accounts.map((a) => [a.id, a])),
    }),
    [categories, accounts],
  );

  const ready = data.data && data.data.month === month ? data.data : null;
  const account = accountFilter || filters.accountId;
  const term = search.trim().toLocaleLowerCase("pt-BR");
  // Com filtro (ou busca), as compras de cartão aparecem uma a uma e as linhas de fatura saem:
  // assim o mesmo dinheiro nunca é contado duas vezes.
  const flat = Boolean(term || account || filters.categoryId || filters.tag.trim() || filters.status || filters.all);
  const monthAll = ready ? monthRows(ready.entries, ready.invoices) : [];
  const rows: MonthRow[] = !ready
    ? []
    : (flat
        ? (filters.all ? (allEntries.data ?? []) : ready.entries).map(
            (e): MonthRow => ({ type: "entry", id: e.id, date: e.dueDate ?? e.entryDate, entry: e }),
          )
        : monthAll
      )
        .filter((r) => !kind || rowKind(r) === kind)
        .filter((r) => {
          if (r.type !== "entry") return true;
          const e = r.entry;
          return (
            (!term || [e.description, e.notes, e.client, e.project].join(" ").toLocaleLowerCase("pt-BR").includes(term)) &&
            (!account || e.accountId === account) &&
            (!filters.categoryId || e.categoryId === filters.categoryId) &&
            (!filters.tag.trim() || e.tags.some((t) => t.toLowerCase() === filters.tag.trim().toLowerCase())) &&
            (!filters.status || e.status === filters.status)
          );
        })
;
  const groups = groupRows(sortRows(rows, sortBy), groupBy, names);
  const sums = monthSums(monthAll);
  const transfers = !ready || kind || flat ? [] : ready.transfers;

  const picked = rows.filter((r) => r.type === "entry" && selected.has(r.id)) as Extract<MonthRow, { type: "entry" }>[];
  const pickedCents = picked.reduce((sum, r) => sum + r.entry.amountCents, 0);
  const unpaid = picked.filter((r) => !r.entry.paidAt && !r.entry.invoiceRef);
  // A baixa em lote usa a data de hoje, e o servidor não aceita antes da data do lançamento.
  const payableIds = unpaid.filter((r) => r.entry.entryDate <= todayIso()).map((r) => r.id);
  const futureCount = unpaid.length - payableIds.length;

  const movable = accounts.filter((a) => !a.archived && a.kind !== "cartao" && (!profileId || a.profileId === profileId));
  const balance = movable.reduce((sum, a) => sum + (a.balanceCents ?? 0), 0);
  const projected = movable.reduce((sum, a) => sum + (a.projectedCents ?? 0), 0);
  const narrow = useMediaQuery("(max-width: 900px)");
  // PJ primeiro; o consolidado mostra um valor por perfil e nunca a soma.
  const results = !ready
    ? []
    : profiles
        .filter((p) => !p.archived && (!profileId || p.id === profileId))
        .sort((a, b) => (a.kind === b.kind ? 0 : a.kind === "pj" ? -1 : 1))
        .map((p) => ({ id: p.id, kind: p.kind, resultCents: profileResult(monthAll, ready.transfers, p.id, month) }));
  const notices = (
    <MonthNotices month={month} profileId={profileId} profiles={profiles} version={version} onOpen={onOpen} />
  );

  function toggle(id: string) {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function bulkPay() {
    setBusy(true);
    setFailure(null);
    try {
      const result = await financeService.bulkPay(payableIds, todayIso());
      toast(`${result.paid} ${result.paid === 1 ? "lançamento baixado" : "lançamentos baixados"}`);
      setSelected(new Set());
      onChanged();
    } catch (err) {
      setFailure({
        title: "Pagamento não registrado",
        message: `Nada foi baixado. ${err instanceof Error ? err.message : ""}`,
        retry: () => void bulkPay(),
      });
      toastError(err, "Não foi possível dar baixa");
    } finally {
      setBusy(false);
    }
  }

  async function bulkDelete() {
    setBusy(true);
    const ids = picked.map((r) => r.id);
    try {
      const count = await financeService.bulkDelete(ids);
      toast(`${count} ${count === 1 ? "lançamento removido" : "lançamentos removidos"}`);
      setSelected(new Set());
      setUndo(ids);
      setDeleting(false);
      onChanged();
    } catch (err) {
      toastError(err, "Não foi possível excluir");
    } finally {
      setBusy(false);
    }
  }

  async function restore() {
    try {
      await financeService.bulkRestore(undo);
      toast("Lançamentos restaurados");
      setUndo([]);
      onChanged();
    } catch (err) {
      toastError(err, "Não foi possível restaurar");
    }
  }

  if (data.error) {
    return (
      <EmptyState
        title="Não deu para carregar"
        message={`Seus dados estão salvos. ${data.error.message}`}
        actions={[{ label: "Tentar de novo", onClick: data.reload }]}
      />
    );
  }
  if (!ready) return <SkeletonRows rows={5} label="Carregando o mês" />;

  const nothing = monthAll.length === 0 && ready.entries.length === 0 && ready.transfers.length === 0;

  return (
    <div>
      <section className={styles.tiles} aria-label="Resumo do mês">
        <div className={styles.tile}>
          <h2 className={styles.tileLabel}>Saldo nas contas hoje</h2>
          <p className={styles.tileValue}>{formatCents(balance)}</p>
          <p className={styles.tileNote}>
            Previsto em {dayMonth(monthRange(currentMonth()).to)}: {formatCents(projected)}
          </p>
        </div>
        <div className={styles.tile}>
          <h2 className={styles.tileLabel}>A pagar</h2>
          <p className={`${styles.tileValue} ${styles.negative}`}>{formatCents(sums.payableCents)}</p>
          <p className={styles.tileNote}>
            {sums.overdueCents > 0 ? `${formatCents(sums.overdueCents)} já vencido` : "nada vencido"}
          </p>
        </div>
        <div className={styles.tile}>
          <h2 className={styles.tileLabel}>A receber</h2>
          <p className={`${styles.tileValue} ${styles.positive}`}>{formatCents(sums.receivableCents)}</p>
          <p className={styles.tileNote}>
            {sums.receivableCount} {sums.receivableCount === 1 ? "lançamento" : "lançamentos"}
          </p>
        </div>
        <div className={styles.tile}>
          <h2 className={styles.tileLabel}>Sobra prevista no mês</h2>
          <p className={styles.tileValueSm}>
            {results[0] ? `${results[0].kind.toUpperCase()} ${formatCents(results[0].resultCents)}` : "—"}
          </p>
          <p className={styles.tileNote}>
            {results.length > 1
              ? `${results.slice(1).map((p) => `${p.kind.toUpperCase()} ${formatCents(p.resultCents)}`).join(" · ")} · não somamos os perfis`
              : "entradas menos saídas com vencimento no mês"}
          </p>
        </div>
      </section>

      {/* No celular os avisos vão para depois da lista: o mês aparece sem rolar. */}
      {!narrow && notices}

      {failure && (
        <div className={styles.failure} role="alert">
          <strong>{failure.title}</strong>
          <p>{failure.message}</p>
          <Button onClick={failure.retry} disabled={busy}>Tentar de novo</Button>
        </div>
      )}
      {undo.length > 0 && (
        <div className={styles.notice} role="status">
          <span>{undo.length} {undo.length === 1 ? "lançamento foi" : "lançamentos foram"} para a lixeira.</span>
          <Button onClick={() => void restore()}>Desfazer</Button>
        </div>
      )}

      {nothing && !flat ? (
        <div className={styles.panelPad}>
          <h2 className={styles.panelTitle}>Nada lançado neste mês</h2>
          <p className={styles.tileNote}>Comece por uma despesa fixa ou importe o extrato.</p>
          <div className={styles.rowActions} style={{ justifyContent: "flex-start", marginTop: 10 }}>
            <Button variant="primary" onClick={onNewEntry}>+ Lançar</Button>
            <Button onClick={() => onOpen("mais")}>Importar extrato</Button>
          </div>
        </div>
      ) : (
        <section className={styles.panel} aria-label="Lançamentos do mês">
          <div className={styles.panelToolbar} role="search" aria-label="Filtrar lançamentos">
            <div className={styles.pills} role="group" aria-label="Tipo">
              {KINDS.map(([value, label]) => (
                <button key={label} type="button" aria-pressed={kind === value} className={kind === value ? `${styles.pill} ${styles.pillOn}` : styles.pill} onClick={() => setKind(value)}>
                  {label}
                </button>
              ))}
            </div>
            <Button className={styles.onlyNarrow} onClick={() => setShowSearch((v) => !v)} aria-expanded={showSearch}>
              Buscar e ordenar
            </Button>
            <div className={showSearch ? styles.tools : `${styles.tools} ${styles.toolsClosed}`}>
              <input
                className={`${styles.control} ${styles.search}`}
                aria-label="Buscar"
                placeholder="Buscar descrição, cliente, projeto"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <Button onClick={() => setShowFilters((v) => !v)} aria-expanded={showFilters}>Filtros</Button>
              <label className={styles.inlineLabel}>
                Agrupar
                <select className={styles.control} value={groupBy} onChange={(e) => setGroupBy(e.target.value as GroupBy)}>
                  <option value="status">Por situação</option>
                  <option value="category">Por categoria</option>
                  <option value="account">Por conta</option>
                  <option value="date">Por data</option>
                </select>
              </label>
              <label className={styles.inlineLabel}>
                Ordenar
                <select className={styles.control} value={sortBy} onChange={(e) => setSortBy(e.target.value as SortBy)}>
                  <option value="date">Vencimento</option>
                  <option value="amount-desc">Maior valor</option>
                  <option value="amount-asc">Menor valor</option>
                  <option value="name">Nome (A–Z)</option>
                </select>
              </label>
              <Button onClick={() => setExporting(true)}>Exportar CSV</Button>
              <Button className={styles.onlyNarrow} aria-pressed={selecting} onClick={() => setSelecting((v) => !v)}>
                Selecionar vários
              </Button>
            </div>
          </div>

          {showFilters && (
            <div className={styles.filterRow}>
              <label className={styles.filterField}>
                Situação
                <select className={styles.control} value={filters.status} onChange={(e) => setFilters({ ...filters, status: e.target.value as Filters["status"] })}>
                  <option value="">Todas</option>
                  <option value="paid">Pagas / recebidas</option>
                  <option value="pending">Pendentes</option>
                  <option value="overdue">Atrasadas</option>
                </select>
              </label>
              <label className={styles.filterField}>
                Categoria
                <select className={styles.control} value={filters.categoryId} onChange={(e) => setFilters({ ...filters, categoryId: e.target.value })}>
                  <option value="">Todas</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </label>
              <label className={styles.filterField}>
                Conta
                <select className={styles.control} value={account} onChange={(e) => { onClearAccount(); setFilters({ ...filters, accountId: e.target.value }); }}>
                  <option value="">Todas</option>
                  {accounts.filter((a) => !profileId || a.profileId === profileId).map((a) => (
                    <option key={a.id} value={a.id}>{a.name}</option>
                  ))}
                </select>
              </label>
              <label className={styles.filterField}>
                Tag
                <input className={styles.control} value={filters.tag} maxLength={30} onChange={(e) => setFilters({ ...filters, tag: e.target.value })} />
              </label>
              <label className={styles.filterField}>
                Período
                <select className={styles.control} value={filters.all ? "all" : "month"} onChange={(e) => setFilters({ ...filters, all: e.target.value === "all" })}>
                  <option value="month">Mês escolhido</option>
                  <option value="all">Tudo</option>
                </select>
              </label>
              <Button onClick={() => { setFilters(NO_FILTERS); onClearAccount(); }}>Limpar filtros</Button>
            </div>
          )}
          {accountFilter && (
            <div className={styles.notice}>
              <span>Só a conta {names.accounts.get(accountFilter)?.name ?? "—"}.</span>
              <Button onClick={onClearAccount}>Mostrar todas</Button>
            </div>
          )}

          {picked.length > 0 && (
            <div className={styles.selectionBar} role="region" aria-label="Selecionados">
              <strong aria-live="polite">
                {picked.length} {picked.length === 1 ? "selecionado" : "selecionados"} · {formatCents(pickedCents)}
              </strong>
              {futureCount > 0 && (
                <span>{futureCount} com data futura: dê baixa uma a uma.</span>
              )}
              <span className={styles.rowActions}>
                <Button variant="primary" onClick={() => void bulkPay()} disabled={busy || payableIds.length === 0}>
                  Marcar como pagas
                </Button>
                <Button onClick={() => setDeleting(true)} disabled={busy}>Excluir</Button>
                <Button onClick={() => setSelected(new Set())} disabled={busy}>Limpar</Button>
              </span>
            </div>
          )}

          {groups.map((group) => (
            <section key={group.key} aria-label={group.label}>
              <h2 className={`${styles.groupHead} ${styles[`tone_${group.tone}`]}`}>
                <span>
                  {group.label} <span aria-hidden="true">·</span> {group.rows.length}
                </span>
                <span>{group.totalCents < 0 ? `− ${formatCents(-group.totalCents)}` : formatCents(group.totalCents)}</span>
              </h2>
              <ul className={styles.rows}>
                {group.rows.map((row) => (
                  <Row
                    key={row.id}
                    row={row}
                    names={names}
                    selecting={selecting}
                    checked={selected.has(row.id)}
                    expanded={expanded === row.id}
                    onCheck={() => toggle(row.id)}
                    onOpen={() =>
                      row.type === "entry"
                        ? setOpen({ entry: row.entry, start: "edit" })
                        : setExpanded((v) => (v === row.id ? null : row.id))
                    }
                    onPay={() =>
                      row.type === "entry"
                        ? setOpen({ entry: row.entry, start: "pay" })
                        : setPaying({ card: row.card, invoice: row.invoice })
                    }
                    onPurchase={(entry) => setOpen({ entry, start: "edit" })}
                  />
                ))}
              </ul>
            </section>
          ))}
          {rows.length === 0 && (
            <p className={styles.footNote}>
              {filters.all && allEntries.loading
                ? "Carregando…"
                : flat || kind
                  ? "Nenhum lançamento com esses filtros."
                  : "Só há compras no cartão neste mês: elas aparecem na fatura do mês do vencimento. A busca mostra cada uma."}
            </p>
          )}

          {transfers.length > 0 && (
            <section aria-label="Transferências">
              <h2 className={`${styles.groupHead} ${styles.tone_muted}`}>
                <span>Transferências · fora dos totais</span>
                <span>{formatCents(transfers.reduce((s, t) => s + t.amountCents, 0))}</span>
              </h2>
              <ul className={styles.rows}>
                {transfers.map((t) => (
                  <li key={t.id} className={styles.transferRow}>
                    <span className={styles.rowDate}>{dayMonth(t.transferDate)}</span>
                    <strong>
                      {t.description} · {names.accounts.get(t.fromAccountId)?.name ?? "—"} →{" "}
                      {names.accounts.get(t.toAccountId)?.name ?? "—"}
                    </strong>
                    <span className={styles.badgeOk}>{t.transferDate > todayIso() ? "Agendada" : "Feita"}</span>
                    <strong>{formatCents(t.amountCents)}</strong>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <p className={styles.footNote}>
            {filters.all
              ? "Todos os lançamentos de todos os meses."
              : `Todos os lançamentos de ${monthName(month).toLowerCase()} nesta tela. Compras no cartão aparecem dentro da fatura.`}
          </p>
        </section>
      )}

      {open && (
        <EntrySheets
          entry={open.entry}
          start={open.start}
          categories={categories}
          accounts={accounts}
          profiles={profiles}
          onClose={() => setOpen(null)}
          onChanged={onChanged}
        />
      )}
      {paying && (
        <InvoicePaySheet
          card={paying.card}
          invoice={paying.invoice}
          accounts={accounts}
          onClose={() => setPaying(null)}
          onPaid={onChanged}
        />
      )}
      {deleting && (
        <Modal title="Excluir os selecionados?" onClose={() => (busy ? undefined : setDeleting(false))}>
          <p className={form.hint}>
            {picked.length} {picked.length === 1 ? "lançamento vai" : "lançamentos vão"} para a lixeira. Em uma série,
            só o item marcado é pulado.
          </p>
          <div className={form.actions}>
            <Button onClick={() => setDeleting(false)} disabled={busy}>Cancelar</Button>
            <Button variant="danger" onClick={() => void bulkDelete()} disabled={busy}>Excluir</Button>
          </div>
        </Modal>
      )}
      {narrow && notices}
      {exporting && (
        <ExportCsvModal
          filter={{
            ...(profileId ? { profileId } : {}),
            ...(kind ? { kind } : {}),
            ...(filters.all ? {} : { dateFrom: monthRange(month).from, dateTo: monthRange(month).to }),
          }}
          onClose={() => setExporting(false)}
        />
      )}
    </div>
  );
}

function Row({
  row,
  names,
  selecting,
  checked,
  expanded,
  onCheck,
  onOpen,
  onPay,
  onPurchase,
}: {
  row: MonthRow;
  names: RowNames;
  selecting: boolean;
  checked: boolean;
  expanded: boolean;
  onCheck: () => void;
  onOpen: () => void;
  onPay: () => void;
  onPurchase: (entry: FinEntry) => void;
}) {
  const [label, badge] = statusOf(row);
  const kind = rowKind(row);
  const description = rowDescription(row);
  const account = rowAccount(row, names);
  const color =
    row.type === "entry" && row.entry.categoryId
      ? (names.categories.get(row.entry.categoryId)?.color ?? "var(--muted)")
      : row.type === "invoice"
        ? "var(--tone-purple)"
        : "var(--muted)";
  const entry = row.type === "entry" ? row.entry : null;
  const meta = [
    rowCategory(row, names),
    entry?.installmentNo ? `${entry.installmentNo}/${entry.installmentTotal}` : "",
    entry?.invoiceRef ? `fatura ${entry.invoiceRef.slice(5)}/${entry.invoiceRef.slice(0, 4)}` : "",
    entry?.recurrenceId ? "repete" : "",
    entry?.tags.length ? entry.tags.map((t) => `#${t}`).join(" ") : "",
  ].filter(Boolean);
  const canPay = rowIsOpen(row) && !entry?.invoiceRef;

  return (
    <li className={checked ? `${styles.rowWrap} ${styles.rowChecked}` : styles.rowWrap}>
      <div
        className={selecting ? `${styles.row} ${styles.rowSelecting}` : styles.row}
        onClick={(ev) => {
          if (!(ev.target as HTMLElement).closest("button, input, label")) onOpen();
        }}
      >
        <span className={styles.rowCheck}>
          {entry && (
            <label className={styles.checkHit}>
              <input type="checkbox" checked={checked} onChange={onCheck} aria-label={`Selecionar ${description}`} />
            </label>
          )}
        </span>
        <span className={styles.rowDate}>{dayMonth(row.date)}</span>
        <span className={styles.rowDot} style={{ background: color }} aria-hidden="true" />
        <button
          type="button"
          className={styles.rowDesc}
          onClick={onOpen}
          {...(row.type === "invoice" ? { "aria-expanded": expanded } : { "aria-haspopup": "dialog" as const })}
        >
          <span className={styles.rowTitle}>
            {description}
            {row.type === "invoice" && <span aria-hidden="true"> {expanded ? "▾" : "▸"}</span>}
          </span>
          <span className={styles.rowMeta}>{meta.join(" · ")}</span>
          <span className={styles.rowMetaNarrow}>{dayMonth(row.date)} · {account}</span>
        </button>
        <span className={styles.rowAccount}>{account}</span>
        <span className={styles.rowStatus}>
          <span className={badge}>{label}</span>
        </span>
        <span className={`${styles.rowAmount} ${kind === "income" ? styles.positive : ""}`}>
          {signed(kind, rowAmount(row))}
        </span>
        <span className={styles.rowAction}>
          {canPay ? (
            <Button onClick={onPay} aria-label={`${kind === "income" ? "Receber" : "Pagar"} ${description}`}>
              {kind === "income" ? "Receber" : "Pagar"}
            </Button>
          ) : (
            <span className={`${styles.statusText} ${badge}`}>{label}</span>
          )}
        </span>
      </div>
      {expanded && row.type === "invoice" && <Purchases cardId={row.card.account.id} invoiceRef={row.invoice.ref} names={names} onPick={onPurchase} />}
    </li>
  );
}

function Purchases({
  cardId,
  invoiceRef,
  names,
  onPick,
}: {
  cardId: string;
  invoiceRef: string;
  names: RowNames;
  onPick: (entry: FinEntry) => void;
}) {
  const detail = useInvoice(cardId, invoiceRef);
  if (detail.error) return <p className={styles.footNote}>Não foi possível carregar as compras.</p>;
  if (!detail.data) return <SkeletonRows rows={2} label="Carregando as compras" />;
  return (
    <ul className={styles.purchases} aria-label="Compras da fatura">
      {detail.data.entries.map((e) => (
        <li key={e.id}>
          <button type="button" className={styles.purchase} onClick={() => onPick(e)} disabled={e.isRefund}>
            <span>{dayMonth(e.entryDate)}</span>
            <span className={styles.purchaseName}>{e.description}{e.isRefund ? " (estorno)" : ""}</span>
            <span className={styles.rowMeta}>{(e.categoryId && names.categories.get(e.categoryId)?.name) || "—"}</span>
            <strong>{e.isRefund ? "− " : ""}{formatCents(e.amountCents)}</strong>
          </button>
        </li>
      ))}
    </ul>
  );
}

/** Proposta de sobra e alertas: o que pede atenção, sem sair da tela. */
function MonthNotices({
  month,
  profileId,
  profiles,
  version,
  onOpen,
}: {
  month: string;
  profileId: string | undefined;
  profiles: FinProfile[];
  version: number;
  onOpen: (tab: "regras" | "mais" | "planejamento") => void;
}) {
  const target =
    profiles.find((p) => p.id === profileId) ?? profiles.find((p) => p.kind === "pf" && !p.archived);
  // Informação extra: se falhar, a tela do mês continua valendo.
  const simulation = useAsyncResource(
    () => (target ? financeService.simulateRules(target.id, month) : Promise.resolve(null)),
    [target?.id, month, version],
  );
  const alerts = useAsyncResource(() => financeService.alerts(profileId), [profileId, version]);
  const sim = simulation.data?.month === month && simulation.data.rules?.length ? simulation.data : null;
  const a = alerts.data?.overdue && month === currentMonth() ? alerts.data : null;
  const lines: { key: string; text: string; tab?: "regras" | "planejamento" }[] = [];
  if (a) {
    if (a.overdue.count) lines.push({ key: "over", text: `${a.overdue.count} ${a.overdue.count === 1 ? "conta vencida" : "contas vencidas"} · ${formatCents(a.overdue.totalCents)}` });
    if (a.dueSoon.count) lines.push({ key: "soon", text: `${a.dueSoon.count} ${a.dueSoon.count === 1 ? "vence" : "vencem"} em até 7 dias · ${formatCents(a.dueSoon.totalCents)}` });
    for (const i of a.closedInvoices) lines.push({ key: `inv-${i.cardId}-${i.ref}`, text: `Fatura ${i.cardName} fechada · ${formatCents(i.remainingCents)} até ${dayMonth(i.dueDate)}` });
    for (const b of a.overBudget) lines.push({ key: `bud-${b.categoryId}`, text: `Orçamento de ${b.name} estourado`, tab: "planejamento" });
    if (a.pendingProposals.count) lines.push({ key: "prop", text: `${a.pendingProposals.count} ${a.pendingProposals.count === 1 ? "proposta de regra" : "propostas de regra"} para confirmar`, tab: "regras" });
  }

  return (
    <>
      {sim && target && (
        <div className={styles.banner}>
          <div>
            <strong>
              {target.name} · {sim.canConfirm ? "sobra do mês" : "sobra simulada"}: {formatCents(sim.leftoverCents)}
            </strong>
            <p className={styles.tileNote}>
              {sim.rules.flatMap((r) => r.items).filter((i) => i.amountCents > 0).length > 0
                ? `Suas regras separam ${sim.rules.flatMap((r) => r.items).filter((i) => i.amountCents > 0).map((i) => `${formatCents(i.amountCents)} para ${i.label}`).join(" e ")} no fechamento do mês${sim.onReceiptCents > 0 ? `, já descontados ${formatCents(sim.onReceiptCents)} de regras por recebimento` : ""}`
                : "Sobra zero ou negativa não gera nada."}
            </p>
          </div>
          <button type="button" className={styles.linkButton} onClick={() => onOpen("regras")}>Ver regras</button>
        </div>
      )}
      {lines.length > 0 && (
        <ul className={styles.alerts} aria-label="Alertas">
          {lines.map((l) => (
            <li key={l.key}>
              {l.tab ? (
                <button type="button" className={styles.linkButton} onClick={() => onOpen(l.tab!)}>{l.text}</button>
              ) : (
                l.text
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
