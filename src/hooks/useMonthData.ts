import { financeService } from "../services/FinanceService";
import type { CardOverview, EntryFilter, FinEntry, FinTransfer, InvoiceSummary } from "../types/finance";
import { currentMonth } from "../utils/finance";
import { entriesOfMonth, monthRange } from "../utils/financeMonth";
import { useAsyncResource, type AsyncResourceState } from "./useAsyncResource";

const PAGE = 200;

/** TODAS as páginas de um filtro: a lista do mês nunca pode ficar cortada. */
export async function listAllEntries(filter: EntryFilter): Promise<FinEntry[]> {
  const all: FinEntry[] = [];
  for (let page = 1; ; page += 1) {
    const result = await financeService.listEntries({ ...filter, page, pageSize: PAGE });
    all.push(...result.items);
    if (result.items.length === 0 || all.length >= result.total) return all;
  }
}

export interface MonthData {
  month: string;
  entries: FinEntry[];
  invoices: { card: CardOverview; invoice: InvoiceSummary }[];
  transfers: FinTransfer[];
}

/**
 * Tudo o que a tela do mês mostra. No mês corrente entram também as pendências que ficaram para trás
 * (vencidas, ou que vencem neste mês), para nada sumir na virada.
 */
export function useMonthData(
  month: string,
  profileId: string | undefined,
  version: number,
): AsyncResourceState<MonthData> {
  return useAsyncResource(async () => {
    const { from, to } = monthRange(month);
    const profile = profileId ? { profileId } : {};
    const isCurrent = month === currentMonth();
    // Sem filtro de datas na busca: a API filtra pela data do lançamento e a tela é por vencimento.
    const [all, cards, transfers] = await Promise.all([
      listAllEntries(profile),
      financeService.listCards(),
      financeService.listTransfers({ ...profile, dateFrom: from, dateTo: to }),
    ]);
    const mine = cards.filter((c) => !profileId || c.account.profileId === profileId);
    const perCard = await Promise.all(
      mine.map(async (card) =>
        (await financeService.listInvoices(card.account.id))
          .filter(
            (i) => i.count > 0 && (i.dueDate.startsWith(month) || (isCurrent && i.status === "overdue")),
          )
          .map((invoice) => ({ card, invoice })),
      ),
    );
    return {
      month,
      entries: entriesOfMonth(all, month, isCurrent),
      invoices: perCard.flat(),
      transfers: transfers.filter((t) => t.transferDate >= from && t.transferDate <= to),
    };
  }, [month, profileId, version]);
}
