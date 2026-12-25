// Regras e Dívidas (componentes REAIS, jsdom). O serviço é falso: nada chama rede.
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../src/services/FinanceService", async () => (await import("./support/financeApi")).financeApiMock());

import { FinancePage } from "../../src/pages/FinancePage";
import { financeService } from "../../src/services/FinanceService";
import type { FinAccount, FinProfile } from "../../src/types/finance";
import type { Debt, Rule, RuleRun, Simulation } from "../../src/types/financeRules";
import { currentMonth } from "../../src/utils/finance";
import { resetFinanceApi } from "./support/financeApi";
import { STAFF, renderApp } from "./support/harness";

const api = vi.mocked(financeService);
afterEach(cleanup);

const PROFILES: FinProfile[] = [{ id: "p-pf", name: "Pessoa Física", kind: "pf", archived: false, taxProvisionBps: null }];
const BANK: FinAccount = {
  id: "a1", profileId: "p-pf", name: "Banco PF", scope: "pf", kind: "conta", archived: false,
  closingDay: null, dueDay: null, creditLimitCents: null, institution: null, payerAccountId: null,
  initialBalanceCents: 0, initialBalanceDate: null, lastReconciledOn: null, lastReconciledBalanceCents: null,
  balanceCents: 100_000, projectedCents: 100_000,
};

const DEBT: Debt = {
  id: "d1", profileId: "p-pf", name: "Empréstimo", originalCents: 800_000, balanceCents: 640_000,
  paidCents: 160_000, committedCents: 0, availableCents: 640_000, percentPaidBps: 2000, priority: 1,
  dueDay: 10, notes: null, settled: false, archived: false, linkedRules: [], rowVersion: 1,
};

const RULE: Rule = {
  id: "r1", profileId: "p-pf", name: "Dízimo", trigger: "on_receipt", position: 1, active: true,
  validFrom: "2031-01-01", validUntil: null, sourceAccountId: "a1",
  base: { includeIncome: true, categoryIds: [], accountIds: [], transferKinds: ["pro_labore"] },
  destinations: [{ id: "x1", type: "expense", shareBps: 1000, fixedCents: null, description: null, categoryId: null, accountId: null, goalId: null, debtId: null }],
  rowVersion: 1,
};

const RUN: RuleRun = {
  id: "run1", ruleId: "r1", ruleName: "Dízimo", profileId: "p-pf", trigger: "on_receipt", status: "pending",
  month: currentMonth(), source: { type: "entry", id: "e1", date: "2031-03-05", description: "Pró-labore", amountCents: 500_000 },
  baseCents: 500_000, totalCents: 50_000,
  items: [{ destinationId: "x1", type: "expense", label: "Separar para Dízimo", amountCents: 50_000, shareBps: 1000, fixedCents: null, capped: false, created: null }],
  canConfirm: true, canUndo: false, decidedAt: null,
};

const SIMULATION: Simulation = {
  profileId: "p-pf", month: currentMonth(), canConfirm: false, receivedCents: 500_000, expensesCents: 436_005,
  transfersOutCents: 0, onReceiptCents: 50_000, leftoverCents: 13_995,
  onReceipt: [{ ruleId: "r1", name: "Dízimo", totalCents: 50_000, status: "pending" }],
  rules: [], finalLeftoverCents: 13_995,
};

beforeEach(() => {
  vi.clearAllMocks();
  resetFinanceApi(api);
  api.listProfiles.mockResolvedValue(PROFILES);
  api.listAccounts.mockResolvedValue([BANK]);
  api.listRules.mockResolvedValue([RULE]);
  api.listProposals.mockResolvedValue([RUN]);
  api.listDebts.mockResolvedValue([DEBT]);
  api.simulateRules.mockResolvedValue(SIMULATION);
});

const open = (aba: string) => renderApp(<FinancePage />, { user: STAFF, route: `/financeiro?aba=${aba}` });

describe("Regras", () => {
  it("mostra a regra, a simulação do mês e o aviso de que nada acontece sozinho", async () => {
    open("regras");
    expect(screen.getByText(/Nada acontece sem você confirmar/)).toBeTruthy();
    const card = await screen.findByRole("region", { name: "Regra Dízimo" });
    expect(card.textContent).toMatch(/1º · Dízimo/);
    expect(card.textContent).toMatch(/Ativa/);
    await waitFor(() => expect(card.textContent).toMatch(/R\$\s500,00/));
    expect(await screen.findByText("Sobra simulada")).toBeTruthy();
    expect(screen.getByText(/só pode ser confirmada no fechamento/)).toBeTruthy();
  });

  it("confirma uma proposta com o valor ajustado", async () => {
    api.confirmProposal.mockResolvedValue({ ...RUN, status: "confirmed" });
    open("regras");
    fireEvent.click(await screen.findByRole("button", { name: "Ver proposta Dízimo" }));
    const dialog = await screen.findByRole("dialog", { name: "Proposta · Dízimo" });
    fireEvent.change(within(dialog).getByLabelText("Separar para Dízimo"), { target: { value: "40000" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Confirmar" }));
    await waitFor(() =>
      expect(api.confirmProposal).toHaveBeenCalledWith("run1", {
        expectedTotalCents: 50_000,
        items: [{ destinationId: "x1", amountCents: 40_000 }],
      }),
    );
  });

  it("ignora a proposta e pausa a regra", async () => {
    api.ignoreProposal.mockResolvedValue({ ...RUN, status: "ignored" });
    api.updateRule.mockResolvedValue({ ...RULE, active: false });
    open("regras");
    fireEvent.click(await screen.findByRole("button", { name: "Ignorar proposta Dízimo" }));
    await waitFor(() => expect(api.ignoreProposal).toHaveBeenCalledWith("run1"));
    fireEvent.click(screen.getByRole("button", { name: "Pausar Dízimo" }));
    await waitFor(() => expect(api.updateRule).toHaveBeenCalledWith("r1", { active: false }));
  });

  it("cria uma regra de sobra: metade para a dívida, metade para outra conta", async () => {
    api.listAccounts.mockResolvedValue([BANK, { ...BANK, id: "a2", name: "Reserva" }]);
    api.createRule.mockResolvedValue(RULE);
    open("regras");
    await screen.findByRole("region", { name: "Regra Dízimo" });
    fireEvent.click(screen.getByRole("button", { name: "+ Nova regra" }));
    const dialog = await screen.findByRole("dialog", { name: "Nova regra" });
    const save = within(dialog).getByRole("button", { name: "Salvar regra" }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    fireEvent.change(within(dialog).getByLabelText("Nome"), { target: { value: "Sobra" } });
    fireEvent.change(within(dialog).getByLabelText("Quando"), { target: { value: "month_close" } });
    fireEvent.change(within(dialog).getByLabelText("Destino"), { target: { value: "account:a2" } });
    fireEvent.change(within(dialog).getByLabelText("Parte"), { target: { value: "50%" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "+ Outro destino" }));
    fireEvent.change(within(dialog).getAllByLabelText("Destino")[1]!, { target: { value: "debt:d1" } });
    fireEvent.change(within(dialog).getAllByLabelText("Parte")[1]!, { target: { value: "60" } });
    expect(within(dialog).getByRole("alert").textContent).toMatch(/passam de 100%/);
    expect(save.disabled).toBe(true);
    fireEvent.change(within(dialog).getAllByLabelText("Parte")[1]!, { target: { value: "50" } });
    expect(within(dialog).getByText(/100% distribuído/).textContent).toMatch(/R\$\s69,98 e R\$\s69,97/);
    fireEvent.click(save);
    await waitFor(() => expect(api.createRule).toHaveBeenCalledTimes(1));
    expect(api.createRule.mock.calls[0]![0]).toMatchObject({
      name: "Sobra",
      profileId: "p-pf",
      trigger: "month_close",
      position: 2,
      sourceAccountId: "a1",
      destinations: [
        { type: "save", accountId: "a2", shareBps: 5000 },
        { type: "debt", debtId: "d1", shareBps: 5000 },
      ],
    });
  });

  it("desfaz uma confirmação pelo histórico", async () => {
    api.listProposals.mockResolvedValue([{ ...RUN, status: "confirmed", canUndo: true, decidedAt: "2031-03-05T12:00:00Z" }]);
    api.undoProposal.mockResolvedValue(RUN);
    open("regras");
    fireEvent.click(await screen.findByRole("button", { name: "Desfazer Dízimo" }));
    await waitFor(() => expect(api.undoProposal).toHaveBeenCalledWith("run1"));
  });
});

describe("Dívidas", () => {
  it("mostra o total, o quanto foi quitado e registra um pagamento sem passar do saldo", async () => {
    api.payDebt.mockResolvedValue(DEBT);
    open("dividas");
    expect(await screen.findByText(/Total devido: R\$\s6\.400,00/)).toBeTruthy();
    expect(screen.getByRole("img", { name: "Empréstimo: 20% quitado" })).toBeTruthy();
    expect(screen.getByText(/sem regra ligada/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Registrar pagamento de Empréstimo" }));
    const dialog = await screen.findByRole("dialog", { name: "Registrar pagamento · Empréstimo" });
    const confirm = within(dialog).getByRole("button", { name: "Confirmar pagamento" }) as HTMLButtonElement;
    fireEvent.change(within(dialog).getByLabelText("Valor pago"), { target: { value: "700000" } });
    expect(confirm.disabled).toBe(true);
    fireEvent.change(within(dialog).getByLabelText("Valor pago"), { target: { value: "10000" } });
    fireEvent.click(confirm);
    await waitFor(() =>
      expect(api.payDebt).toHaveBeenCalledWith("d1", expect.objectContaining({ amountCents: 10_000, createEntry: true, accountId: "a1" })),
    );
  });

  it("cadastra dívida e ajusta o saldo com motivo", async () => {
    api.createDebt.mockResolvedValue(DEBT);
    api.adjustDebt.mockResolvedValue(DEBT);
    open("dividas");
    fireEvent.click(await screen.findByRole("button", { name: "+ Nova dívida" }));
    let dialog = await screen.findByRole("dialog", { name: "Nova dívida" });
    fireEvent.change(within(dialog).getByLabelText("Nome"), { target: { value: "Cartão antigo" } });
    fireEvent.change(within(dialog).getByLabelText("Valor original"), { target: { value: "100000" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(api.createDebt).toHaveBeenCalledWith(expect.objectContaining({ name: "Cartão antigo", originalCents: 100_000, profileId: "p-pf" })));
    fireEvent.click(await screen.findByRole("button", { name: "Ajustar saldo de Empréstimo" }));
    dialog = await screen.findByRole("dialog", { name: "Ajustar saldo · Empréstimo" });
    fireEvent.change(within(dialog).getByLabelText("Saldo que falta"), { target: { value: "500000" } });
    const adjust = within(dialog).getByRole("button", { name: "Ajustar" }) as HTMLButtonElement;
    expect(adjust.disabled).toBe(true);
    fireEvent.change(within(dialog).getByLabelText("Motivo"), { target: { value: "Renegociação" } });
    fireEvent.click(adjust);
    await waitFor(() => expect(api.adjustDebt).toHaveBeenCalledWith("d1", { balanceCents: 500_000, reason: "Renegociação" }));
  });
});
