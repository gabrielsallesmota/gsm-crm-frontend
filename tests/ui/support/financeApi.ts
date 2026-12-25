// Serviço financeiro falso dos testes de tela: TODOS os métodos do repositório real viram vi.fn,
// para uma chamada nova nunca estourar "is not a function".
import { vi } from "vitest";
import { FinanceApiRepository } from "../../../src/repositories/api/FinanceApiRepository";

const NAMES = Object.getOwnPropertyNames(FinanceApiRepository.prototype).filter((n) => n !== "constructor");

export function financeApiMock() {
  return { financeService: Object.fromEntries(NAMES.map((n) => [n, vi.fn()])) };
}

export const emptyAlerts = () => ({
  overdue: { count: 0, totalCents: 0, items: [] },
  dueSoon: { count: 0, totalCents: 0, items: [] },
  closedInvoices: [],
  overBudget: [],
  pendingProposals: { count: 0, totalCents: 0 },
});

/** Zera chamadas e respostas e deixa o mínimo vazio para qualquer tela abrir. */
export function resetFinanceApi(api: object): void {
  const fns = api as Record<string, ReturnType<typeof vi.fn>>;
  for (const fn of Object.values(fns)) fn.mockReset();
  const lists = [
    "listProfiles", "listCategories", "listAccounts", "listCards", "listInvoices", "listTransfers",
    "listRecurrences", "listBudgets", "listGoals", "listImports", "listPeriods", "listRules",
    "listProposals", "listDebts",
  ];
  for (const name of lists) fns[name]!.mockResolvedValue([]);
  fns["listEntries"]!.mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 50 });
  fns["report"]!.mockResolvedValue({ rows: [] });
  fns["alerts"]!.mockResolvedValue(emptyAlerts());
  fns["projection"]!.mockResolvedValue({ startDate: "2031-03-01", endDate: "2031-05-29", profiles: [] });
  fns["simulateRules"]!.mockRejectedValue(new Error("sem simulação"));
  fns["dashboard"]!.mockRejectedValue(new Error("sem painel"));
  fns["overview"]!.mockRejectedValue(new Error("sem visão"));
}
