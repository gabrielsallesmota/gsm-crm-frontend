// Financeiro interno da GSM — página, mês, lançamentos, cartões e cadastros com os componentes REAIS
// (jsdom). O serviço de API é substituído: nada aqui chama rede.
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../src/services/FinanceService", async () => (await import("./support/financeApi")).financeApiMock());

import { FinancePage } from "../../src/pages/FinancePage";
import { financeService } from "../../src/services/FinanceService";
import type {
  CardOverview,
  FinAccount,
  FinCategory,
  FinEntry,
  FinProfile,
  InvoiceDetail,
  InvoiceSummary,
} from "../../src/types/finance";
import { currentMonth, todayIso } from "../../src/utils/finance";
import { emptyAlerts, resetFinanceApi } from "./support/financeApi";
import { STAFF, renderApp } from "./support/harness";

const api = vi.mocked(financeService);

afterEach(cleanup);

const OVERVIEW = {
  consolidated: true,
  profiles: [
    { profileId: "p-pf", name: "Pessoa Física", kind: "pf" as const, incomeCents: 300_000, expenseCents: 200_000, resultCents: 100_000, liquidCents: 500_000, cardDebtCents: 0 },
    { profileId: "p-pj", name: "Empresa", kind: "pj" as const, incomeCents: 1_000_000, expenseCents: 20_000, resultCents: 980_000, liquidCents: 2_000_000, cardDebtCents: 50_000 },
  ],
  positions: { liquidCents: 2_500_000, cardDebtCents: 50_000, netCents: 2_450_000 },
};

const PF_ID = "p-pf";
const PJ_ID = "p-pj";
const PROFILES: FinProfile[] = [
  { id: PF_ID, name: "Pessoa Física", kind: "pf", archived: false, taxProvisionBps: null },
  { id: PJ_ID, name: "GSM Automação — Pessoa Jurídica", kind: "pj", archived: false, taxProvisionBps: null },
];

const CATEGORIES: FinCategory[] = [
  { id: "c-soft", profileId: PJ_ID, name: "Ferramentas e software", kind: "expense", scope: "pj", color: "#4aa3ff", monthlyBudgetCents: 20000, archived: false, budgetRollover: false, costBehavior: null },
  { id: "c-home", profileId: PF_ID, name: "Moradia", kind: "expense", scope: "pf", color: "#f5b13d", monthlyBudgetCents: null, archived: false, budgetRollover: false, costBehavior: null },
  { id: "c-cli", profileId: PJ_ID, name: "Clientes (serviços)", kind: "income", scope: "pj", color: "#2ee66e", monthlyBudgetCents: null, archived: false, budgetRollover: false, costBehavior: null },
];

const SIMULATION = {
  profileId: PF_ID,
  month: currentMonth(),
  canConfirm: false,
  receivedCents: 500_000,
  expensesCents: 436_005,
  transfersOutCents: 0,
  onReceiptCents: 50_000,
  leftoverCents: 13_995,
  onReceipt: [],
  rules: [
    {
      ruleId: "r1", ruleName: "Sobra", name: "Sobra", position: 2, status: "simulation" as const,
      receivedCents: 0, expensesCents: 0, transfersOutCents: 0, priorRulesCents: 0, baseCents: 13_995, totalCents: 13_995,
      items: [],
    },
  ],
  finalLeftoverCents: 0,
};

function entry(overrides: Partial<FinEntry> = {}): FinEntry {
  return {
    id: "e1",
    profileId: PJ_ID,
    kind: "expense",
    scope: "pj",
    categoryId: "c-soft",
    accountId: null,
    amountCents: 15_000,
    description: "Ferramentas",
    entryDate: `${currentMonth()}-01`,
    dueDate: null,
    paidAt: null,
    paymentMethod: "",
    notes: "",
    recurrenceId: null,
    installmentNo: null,
    installmentTotal: null,
    isFixed: false,
    tags: [],
    client: null,
    project: null,
    confirmed: true,
    invoiceRef: null,
    isRefund: false,
    paymentState: null,
    status: "pending",
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  resetFinanceApi(api);
  api.overview.mockResolvedValue(OVERVIEW);
  api.listProfiles.mockResolvedValue(PROFILES);
  api.listCategories.mockResolvedValue(CATEGORIES);
  api.listEntries.mockResolvedValue({ items: [entry()], total: 1, page: 1, pageSize: 50 });
});

function open(route = "/financeiro") {
  return renderApp(<FinancePage />, { user: STAFF, route });
}

const month = currentMonth();
const day = (d: number) => `${month}-${String(d).padStart(2, "0")}`;

const BANK_PJ: FinAccount = {
  id: "bank1", profileId: PJ_ID, name: "Banco PJ", scope: "pj", kind: "conta", archived: false,
  closingDay: null, dueDay: null, creditLimitCents: null, institution: null, payerAccountId: null,
  initialBalanceCents: 0, initialBalanceDate: null, lastReconciledOn: null, lastReconciledBalanceCents: null,
  balanceCents: 700_000, projectedCents: 650_000,
};

async function openMonth(route = "/financeiro") {
  open(route);
  return await screen.findByRole("region", { name: "Lançamentos do mês" });
}

describe("Mês", () => {
  it("é a tela inicial: resumo sem somar perfis, grupos por situação e rodapé com o que entra", async () => {
    api.listAccounts.mockResolvedValue([BANK_PJ]);
    api.listEntries.mockResolvedValue({
      items: [
        entry({ id: "a", description: "Energia", entryDate: day(1), status: "overdue", dueDate: day(1) }),
        entry({ id: "b", description: "Internet", entryDate: day(1), amountCents: 10_000 }),
        entry({ id: "c", description: "Contrato", entryDate: day(1), kind: "income", amountCents: 500_000 }),
        entry({ id: "d", description: "Domínio", entryDate: day(1), paidAt: day(1), status: "paid" }),
      ],
      total: 4, page: 1, pageSize: 200,
    });
    const list = await openMonth();
    for (const group of ["Vencidas", "A pagar", "A receber", "Pagas"]) {
      expect(within(list).getByRole("region", { name: group })).toBeTruthy();
    }
    const tiles = screen.getByRole("region", { name: "Resumo do mês" });
    expect(tiles.textContent).toMatch(/R\$\s7\.000,00/); // saldo nas contas
    expect(tiles.textContent).toMatch(/R\$\s250,00/); // a pagar: 150 + 100
    expect(tiles.textContent).toMatch(/R\$\s150,00 já vencido/);
    // sobra pelo vencimento, por perfil: 5.000 − 150 − 100 − 150 na PJ; nada na PF
    expect(tiles.textContent).toMatch(/PJ R\$\s4\.600,00/);
    expect(tiles.textContent).toMatch(/PF R\$\s0,00 · não somamos os perfis/);
    expect(within(list).getByText(/Compras no cartão aparecem dentro da fatura/)).toBeTruthy();
  });

  it("traz TODAS as páginas do mês", async () => {
    api.listEntries.mockImplementation(async (filter) => ({
      items: [entry({ id: `p${filter.page}`, description: `Página ${filter.page}` })],
      total: 2, page: filter.page ?? 1, pageSize: 200,
    }));
    const list = await openMonth();
    expect(within(list).getByText("Página 1")).toBeTruthy();
    expect(within(list).getByText("Página 2")).toBeTruthy();
  });

  it("compra de cartão não aparece solta: só a fatura, que abre as compras", async () => {
    api.listAccounts.mockResolvedValue([CARD, BANK_PJ]);
    api.listCards.mockResolvedValue([overview()]);
    api.listInvoices.mockResolvedValue([invoice({ ref: month, dueDate: day(20) })]);
    api.getInvoice.mockResolvedValue(detail());
    api.listEntries.mockResolvedValue({
      items: [entry({ id: "p1", description: "Notebook", accountId: "card1", invoiceRef: month })],
      total: 1, page: 1, pageSize: 200,
    });
    const list = await openMonth();
    expect(within(list).queryByText("Notebook")).toBeNull();
    const row = within(list).getByRole("button", { name: /^Fatura Nubank PJ · 2 compras/ });
    fireEvent.click(row);
    expect(await within(list).findByRole("list", { name: "Compras da fatura" })).toBeTruthy();
    expect(within(list).getByText("Notebook")).toBeTruthy();
    fireEvent.click(within(list).getByRole("button", { name: /^Pagar Fatura Nubank PJ/ }));
    expect(await screen.findByRole("dialog", { name: "Pagar a fatura?" })).toBeTruthy();
  });

  it("'Pagar' abre a baixa; sem mudar nada envia só a data, com mudança envia os extras", async () => {
    api.payEntry.mockResolvedValue(entry({ status: "paid" }));
    api.listEntries.mockResolvedValue({ items: [entry({ entryDate: "2020-03-02", dueDate: day(1) })], total: 1, page: 1, pageSize: 200 });
    await openMonth();
    fireEvent.click(screen.getByRole("button", { name: "Pagar Ferramentas" }));
    let dialog = await screen.findByRole("dialog", { name: "Pagar · Ferramentas" });
    fireEvent.change(within(dialog).getByLabelText("Data do pagamento"), { target: { value: "2031-03-06" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Confirmar pagamento" }));
    await waitFor(() => expect(api.payEntry).toHaveBeenCalledWith("e1", "2031-03-06"));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    fireEvent.click(await screen.findByRole("button", { name: "Pagar Ferramentas" }));
    dialog = await screen.findByRole("dialog", { name: "Pagar · Ferramentas" });
    fireEvent.change(within(dialog).getByLabelText("Valor pago"), { target: { value: "16000" } });
    fireEvent.change(within(dialog).getByLabelText("Observação"), { target: { value: "com juros" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Confirmar pagamento" }));
    await waitFor(() =>
      expect(api.payEntry).toHaveBeenLastCalledWith("e1", todayIso(), { amountCents: 16_000, notes: "com juros" }),
    );
  });

  it("lançamento futuro: a baixa sugere a data dele e fica fora do lote", async () => {
    api.listEntries.mockResolvedValue({ items: [entry({ entryDate: "2031-03-02", dueDate: day(1) })], total: 1, page: 1, pageSize: 200 });
    await openMonth();
    fireEvent.click(screen.getByLabelText("Selecionar Ferramentas"));
    const bar = screen.getByRole("region", { name: "Selecionados" });
    expect(bar.textContent).toMatch(/1 com data futura/);
    expect((within(bar).getByRole("button", { name: "Marcar como pagas" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Pagar Ferramentas" }));
    const dialog = await screen.findByRole("dialog", { name: "Pagar · Ferramentas" });
    expect((within(dialog).getByLabelText("Data do pagamento") as HTMLInputElement).value).toBe("2031-03-02");
  });

  it("tocar na linha abre a edição com baixa, duplicar e excluir", async () => {
    const list = await openMonth();
    fireEvent.click(within(list).getByRole("button", { name: /^Ferramentas/ }));
    const dialog = await screen.findByRole("dialog", { name: "Editar despesa" });
    expect(within(dialog).getByRole("button", { name: "Marcar como paga" })).toBeTruthy();
    expect(within(dialog).getByRole("button", { name: "Duplicar" })).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Excluir" }));
    const confirm = await screen.findByRole("dialog", { name: "Excluir lançamento?" });
    api.deleteEntry.mockResolvedValue(1);
    fireEvent.click(within(confirm).getByRole("button", { name: "Excluir" }));
    await waitFor(() => expect(api.deleteEntry).toHaveBeenCalledWith("e1", false));
  });

  it("lançamento pago oferece estornar a baixa", async () => {
    api.listEntries.mockResolvedValue({ items: [entry({ paidAt: "2031-03-02", status: "paid" })], total: 1, page: 1, pageSize: 200 });
    api.unpayEntry.mockResolvedValue(entry());
    const list = await openMonth();
    fireEvent.click(within(list).getByRole("button", { name: /^Ferramentas/ }));
    const dialog = await screen.findByRole("dialog", { name: "Editar despesa" });
    fireEvent.click(within(dialog).getByRole("button", { name: /Estornar baixa/ }));
    await waitFor(() => expect(api.unpayEntry).toHaveBeenCalledWith("e1"));
  });

  it("exclusão de lançamento de série oferece 'só este' e 'este e os próximos'", async () => {
    api.listEntries.mockResolvedValue({
      items: [entry({ recurrenceId: "r1", isFixed: true })],
      total: 1, page: 1, pageSize: 200,
    });
    api.deleteEntry.mockResolvedValue(4);
    const list = await openMonth();
    fireEvent.click(within(list).getByRole("button", { name: /^Ferramentas/ }));
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Excluir" }));
    const dialog = await screen.findByRole("dialog", { name: "Excluir lançamento?" });
    expect(within(dialog).getByText(/é assim que se encerra um lançamento fixo/)).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Este e os próximos" }));
    await waitFor(() => expect(api.deleteEntry).toHaveBeenCalledWith("e1", true));
  });

  it("seleciona vários, soma, paga e exclui em lote com desfazer", async () => {
    api.listEntries.mockResolvedValue({
      items: [entry({ entryDate: "2020-03-02", dueDate: day(1) }), entry({ id: "e2", description: "Internet", amountCents: 5_000, entryDate: "2020-03-02", dueDate: day(1) })],
      total: 2, page: 1, pageSize: 200,
    });
    api.bulkPay.mockResolvedValue({ paid: 2, skipped: 0 });
    api.bulkDelete.mockResolvedValue(2);
    api.bulkRestore.mockResolvedValue(2);
    await openMonth();
    fireEvent.click(screen.getByLabelText("Selecionar Ferramentas"));
    fireEvent.click(screen.getByLabelText("Selecionar Internet"));
    let bar = screen.getByRole("region", { name: "Selecionados" });
    expect(bar.textContent).toMatch(/2 selecionados · R\$\s200,00/);
    fireEvent.click(within(bar).getByRole("button", { name: "Marcar como pagas" }));
    await waitFor(() => expect(api.bulkPay).toHaveBeenCalledWith(["e1", "e2"], todayIso()));
    await waitFor(() => expect(screen.queryByRole("region", { name: "Selecionados" })).toBeNull());
    fireEvent.click(await screen.findByLabelText("Selecionar Ferramentas"));
    bar = screen.getByRole("region", { name: "Selecionados" });
    fireEvent.click(within(bar).getByRole("button", { name: "Excluir" }));
    const dialog = await screen.findByRole("dialog", { name: "Excluir os selecionados?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Excluir" }));
    await waitFor(() => expect(api.bulkDelete).toHaveBeenCalledWith(["e1"]));
    fireEvent.click(await screen.findByRole("button", { name: "Desfazer" }));
    await waitFor(() => expect(api.bulkRestore).toHaveBeenCalledWith(["e1"]));
  });

  it("falha no lote avisa que nada foi baixado e deixa tentar de novo", async () => {
    api.bulkPay.mockRejectedValueOnce(new Error("conflito")).mockResolvedValue({ paid: 1, skipped: 0 });
    api.listEntries.mockResolvedValue({ items: [entry({ entryDate: "2020-03-02", dueDate: day(1) })], total: 1, page: 1, pageSize: 200 });
    await openMonth();
    fireEvent.click(screen.getByLabelText("Selecionar Ferramentas"));
    fireEvent.click(screen.getByRole("button", { name: "Marcar como pagas" }));
    const failure = (await screen.findByText("Pagamento não registrado")).closest("div") as HTMLElement;
    expect(failure.textContent).toMatch(/Nada foi baixado. conflito/);
    fireEvent.click(within(failure).getByRole("button", { name: "Tentar de novo" }));
    await waitFor(() => expect(api.bulkPay).toHaveBeenCalledTimes(2));
  });

  it("busca, tipo e filtros", async () => {
    api.listEntries.mockResolvedValue({
      items: [entry({ tags: ["infra"] }), entry({ id: "e2", description: "Contrato", kind: "income" })],
      total: 2, page: 1, pageSize: 200,
    });
    const list = await openMonth();
    fireEvent.click(within(list).getByRole("button", { name: "Receitas" }));
    expect(within(list).queryByText("Ferramentas")).toBeNull();
    fireEvent.click(within(list).getByRole("button", { name: "Tudo" }));
    fireEvent.change(within(list).getByLabelText("Buscar"), { target: { value: "contra" } });
    expect(within(list).queryByText("Ferramentas")).toBeNull();
    fireEvent.change(within(list).getByLabelText("Buscar"), { target: { value: "" } });
    fireEvent.click(within(list).getByRole("button", { name: "Filtros" }));
    fireEvent.change(within(list).getByLabelText("Tag"), { target: { value: "infra" } });
    expect(within(list).queryByText("Contrato")).toBeNull();
    expect(within(list).getByText("Ferramentas")).toBeTruthy();
    fireEvent.change(within(list).getByLabelText("Período"), { target: { value: "all" } });
    await waitFor(() => expect(api.listEntries).toHaveBeenLastCalledWith({ page: 1, pageSize: 200 }));
  });

  it("mostra os alertas e a sobra simulada com o caminho para as regras", async () => {
    api.alerts.mockResolvedValue({
      ...emptyAlerts(),
      overdue: { count: 2, totalCents: 30_000, items: [] },
      pendingProposals: { count: 1, totalCents: 50_000 },
    });
    api.simulateRules.mockResolvedValue(SIMULATION);
    open();
    const alerts = await screen.findByRole("list", { name: "Alertas" });
    expect(alerts.textContent).toMatch(/2 contas vencidas · R\$\s300,00/);
    expect(await screen.findByText(/sobra simulada: R\$\s139,95/)).toBeTruthy();
    fireEvent.click(within(alerts).getByRole("button", { name: /1 proposta de regra/ }));
    await waitFor(() => expect(screen.getByRole("tab", { name: "Regras" }).getAttribute("aria-selected")).toBe("true"));
  });

  it("mês sem lançamentos mostra o estado vazio com a ação de criar", async () => {
    api.listEntries.mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 200 });
    open();
    expect(await screen.findByRole("heading", { name: "Nada lançado neste mês" })).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "+ Lançar" })).toHaveLength(2); // cabeçalho + estado vazio
    fireEvent.click(screen.getByRole("button", { name: "Importar extrato" }));
    expect(await screen.findByRole("heading", { name: "Importar extrato" })).toBeTruthy();
  });

  it("trocar de mês e de perfil refaz a consulta com os parâmetros certos", async () => {
    await openMonth();
    fireEvent.click(screen.getByRole("button", { name: "Mês anterior" }));
    await waitFor(() => expect(api.overview).toHaveBeenLastCalledWith(expect.not.stringMatching(month), undefined));
    fireEvent.change(screen.getByLabelText("Perfil"), { target: { value: PF_ID } });
    await waitFor(() => expect(api.overview).toHaveBeenLastCalledWith(expect.stringMatching(/^\d{4}-\d{2}$/), PF_ID));
    await waitFor(() =>
      expect(api.listEntries).toHaveBeenLastCalledWith(expect.objectContaining({ profileId: PF_ID })),
    );
  });

  it("erro do servidor vira mensagem com 'Tentar de novo'", async () => {
    api.listEntries.mockRejectedValueOnce(new Error("falhou"));
    open();
    expect(await screen.findByText("Não deu para carregar")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findByRole("region", { name: "Lançamentos do mês" })).toBeTruthy();
  });

  it("?lancar=1 (barra do celular) abre o formulário", async () => {
    open("/financeiro?lancar=1");
    expect(await screen.findByRole("dialog", { name: "Novo lançamento" })).toBeTruthy();
  });
});

describe("Novo lançamento", () => {
  async function openForm() {
    api.listAccounts.mockResolvedValue([BANK_PJ, { ...BANK_PJ, id: "bank2", name: "Banco PF", profileId: PF_ID, scope: "pf" }]);
    await openMonth();
    await waitFor(() => expect(api.listAccounts).toHaveBeenCalled());
    fireEvent.click(screen.getByRole("button", { name: "+ Lançar" }));
    return await screen.findByRole("dialog", { name: "Novo lançamento" });
  }

  it("a categoria segue o tipo e o perfil da conta escolhida", async () => {
    const dialog = await openForm();
    const select = within(dialog).getByLabelText("Categoria") as HTMLSelectElement;
    const options = () => Array.from(select.options).map((o) => o.textContent);
    expect(options()).toEqual(["Escolha", "Ferramentas e software"]); // despesa PJ
    fireEvent.change(within(dialog).getByLabelText("Conta ou cartão"), { target: { value: "bank2" } });
    expect(options()).toEqual(["Escolha", "Moradia"]);
    fireEvent.click(within(dialog).getByRole("radio", { name: "Receita" }));
    expect(options()).toEqual(["Escolha"]); // nenhuma receita PF cadastrada
  });

  it("bloqueia envio inválido e mostra o motivo", async () => {
    const dialog = await openForm();
    const save = within(dialog).getByRole("button", { name: "Salvar" }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    fireEvent.change(within(dialog).getByLabelText("Valor"), { target: { value: "100" } });
    expect(within(dialog).getByRole("alert").textContent).toMatch(/descrição/);
    fireEvent.change(within(dialog).getByLabelText("Descrição"), { target: { value: "Hospedagem" } });
    fireEvent.change(within(dialog).getByLabelText("Valor"), { target: { value: "0" } });
    expect(within(dialog).getByRole("alert").textContent).toMatch(/maior que zero/);
  });

  it("cria uma série mensal com valor, categoria, conta e tags", async () => {
    api.createEntries.mockResolvedValue([entry(), entry({ id: "e2" })]);
    const dialog = await openForm();
    fireEvent.change(within(dialog).getByLabelText("Descrição"), { target: { value: "Hospedagem" } });
    fireEvent.change(within(dialog).getByLabelText("Valor"), { target: { value: "9900" } }); // R$ 99,00
    fireEvent.change(within(dialog).getByLabelText("Categoria"), { target: { value: "c-soft" } });
    fireEvent.change(within(dialog).getByLabelText("Forma"), { target: { value: "months" } });
    fireEvent.change(within(dialog).getByLabelText("Meses"), { target: { value: "12" } });
    fireEvent.change(within(dialog).getByLabelText("Tags"), { target: { value: " infra, Anual ,," } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(api.createEntries).toHaveBeenCalledTimes(1));
    expect(api.createEntries.mock.calls[0]![0]).toMatchObject({
      kind: "expense",
      profileId: PJ_ID,
      accountId: "bank1",
      description: "Hospedagem",
      amountCents: 9900,
      categoryId: "c-soft",
      repeatMonths: 12,
      tags: ["infra", "Anual"],
    });
  });

  it("transferência nasce no mesmo painel", async () => {
    const dialog = await openForm();
    fireEvent.click(within(dialog).getByRole("radio", { name: "Transferência" }));
    expect(within(dialog).getByRole("button", { name: "Transferir" })).toBeTruthy();
  });
});

describe("Mais: cadastros", () => {
  it("cria despesa com orçamento", async () => {
    api.createCategory.mockResolvedValue(CATEGORIES[0]!);
    open("/financeiro?aba=categorias");
    const cats = await screen.findByRole("region", { name: "Categorias" });
    fireEvent.click(within(cats).getByRole("button", { name: "+ Categoria" }));
    const dialog = await screen.findByRole("dialog", { name: "Nova categoria" });
    fireEvent.change(within(dialog).getByLabelText("Nome"), { target: { value: "Cursos" } });
    fireEvent.change(within(dialog).getByLabelText("Orçamento mensal"), { target: { value: "50000" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Adicionar" }));
    await waitFor(() => expect(api.createCategory).toHaveBeenCalledTimes(1));
    expect(api.createCategory.mock.calls[0]![0]).toMatchObject({
      name: "Cursos",
      kind: "expense",
      profileId: PF_ID,
      monthlyBudgetCents: 50000,
    });
  });

  it("arquiva categoria pela edição", async () => {
    api.updateCategory.mockResolvedValue(CATEGORIES[0]!);
    open("/financeiro?aba=categorias");
    fireEvent.click(await screen.findByRole("button", { name: "Editar Moradia" }));
    const dialog = await screen.findByRole("dialog", { name: "Editar categoria" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Arquivar" }));
    await waitFor(() => expect(api.updateCategory).toHaveBeenCalledWith("c-home", { archived: true }));
  });

  it("lixeira restaura lançamento excluído", async () => {
    api.listEntries.mockResolvedValue({ items: [entry({ description: "Apagado" })], total: 1, page: 1, pageSize: 100 });
    api.restoreEntry.mockResolvedValue(entry());
    open("/financeiro?aba=mais");
    fireEvent.click(await screen.findByRole("button", { name: /Restaurar Apagado/ }));
    await waitFor(() => expect(api.restoreEntry).toHaveBeenCalledWith("e1"));
    expect(api.listEntries).toHaveBeenCalledWith(expect.objectContaining({ trash: true }));
  });
});

// ---------------------------------------------------------------------------------------------
// Cartão de crédito e faturas
// ---------------------------------------------------------------------------------------------

const CARD: FinAccount = {
  id: "card1",
  profileId: PJ_ID,
  name: "Nubank PJ",
  scope: "pj",
  kind: "cartao",
  archived: false,
  closingDay: 10,
  dueDay: 20,
  creditLimitCents: 500_000,
  institution: null,
  payerAccountId: null,
  initialBalanceCents: 0,
  initialBalanceDate: null,
  lastReconciledOn: null,
  lastReconciledBalanceCents: null,
  balanceCents: null,
  projectedCents: null,
};

function invoice(overrides: Partial<InvoiceSummary> = {}): InvoiceSummary {
  return {
    ref: "2031-03",
    periodStart: "2031-02-11",
    closingDate: "2031-03-10",
    dueDate: "2031-03-20",
    total: 50_000,
    paidTotal: 0,
    remaining: 50_000,
    count: 2,
    unpaidCount: 2,
    paidOn: null,
    status: "closed",
    ...overrides,
  };
}

function overview(overrides: Partial<CardOverview> = {}): CardOverview {
  return {
    account: CARD,
    usedCents: 450_000,
    availableCents: 50_000,
    current: invoice(),
    next: invoice({ ref: "2031-04", total: 0, count: 0, unpaidCount: 0, status: "open" }),
    ...overrides,
  };
}

function detail(overrides: Partial<InvoiceDetail> = {}): InvoiceDetail {
  return {
    card: CARD,
    invoice: invoice(),
    payments: [],
    entries: [
      entry({ id: "p1", description: "Notebook", amountCents: 30_000, accountId: "card1", installmentNo: 1, installmentTotal: 3 }),
      entry({ id: "p2", description: "Domínio", amountCents: 20_000, accountId: "card1" }),
    ],
    byCategory: [{ name: "Ferramentas e software", color: "#4aa3ff", total: 50_000, count: 2 }],
    ...overrides,
  };
}

describe("Cartões", () => {
  beforeEach(() => {
    api.listAccounts.mockResolvedValue([CARD]);
    api.listCards.mockResolvedValue([overview()]);
    api.listInvoices.mockResolvedValue([invoice(), invoice({ ref: "2031-02", total: 1000, status: "paid", unpaidCount: 0 })]);
    api.getInvoice.mockResolvedValue(detail());
  });

  it("mostra o cartão, a fatura atual, o limite e o detalhe das compras com parcelas", async () => {
    open("/financeiro?aba=cartoes");
    const tile = await screen.findByRole("region", { name: "Fatura de Nubank PJ" });
    expect(await within(tile).findByText(/Notebook/)).toBeTruthy();
    expect(within(tile).getAllByText(/R\$\s500,00/).length).toBeGreaterThan(0);
    expect(within(tile).getByText(/Fechada|Atrasada/)).toBeTruthy();
    expect(within(tile).getByText(/do limite usado · disponível/)).toBeTruthy();
    expect(within(tile).getByText(/\(1\/3\)/)).toBeTruthy();
    expect(screen.getByRole("list", { name: "Fatura por categoria" })).toBeTruthy();
    expect(api.getInvoice).toHaveBeenCalledWith("card1", "2031-03");
  });

  const BANK: FinAccount = { ...CARD, id: "bank1", name: "Banco PJ", kind: "conta", closingDay: null, dueDay: null, creditLimitCents: null };

  it("paga a fatura com a conta pagadora e avisa que não duplica a despesa", async () => {
    api.listAccounts.mockResolvedValue([CARD, BANK]);
    api.payInvoice.mockResolvedValue(invoice({ status: "paid", paidTotal: 50_000, remaining: 0 }));
    open("/financeiro?aba=cartoes");
    fireEvent.click(await screen.findByRole("button", { name: "Pagar fatura" }));
    const dialog = await screen.findByRole("dialog", { name: "Pagar a fatura?" });
    expect(within(dialog).getByText(/não cria uma despesa nova/)).toBeTruthy();
    await waitFor(() => expect((within(dialog).getByLabelText("Conta pagadora") as HTMLSelectElement).value).toBe("bank1"));
    fireEvent.click(within(dialog).getByRole("button", { name: "Pagar fatura" }));
    await waitFor(() => expect(api.payInvoice).toHaveBeenCalledTimes(1));
    expect(api.payInvoice).toHaveBeenCalledWith("card1", "2031-03", {
      payerAccountId: "bank1",
      amountCents: 50_000,
      paidAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
    });
  });

  it("aceita pagamento parcial e não deixa passar do que falta", async () => {
    api.listAccounts.mockResolvedValue([CARD, BANK]);
    api.payInvoice.mockResolvedValue(invoice({ status: "partial", paidTotal: 20_000, remaining: 30_000 }));
    open("/financeiro?aba=cartoes");
    fireEvent.click(await screen.findByRole("button", { name: "Pagar fatura" }));
    const dialog = await screen.findByRole("dialog", { name: "Pagar a fatura?" });
    await waitFor(() => expect((within(dialog).getByLabelText("Conta pagadora") as HTMLSelectElement).value).toBe("bank1"));
    fireEvent.change(within(dialog).getByLabelText("Valor a pagar"), { target: { value: "60000" } });
    expect(within(dialog).getByRole("alert").textContent).toMatch(/não pode passar/);
    expect((within(dialog).getByRole("button", { name: "Pagar fatura" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(within(dialog).getByLabelText("Valor a pagar"), { target: { value: "20000" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Pagar fatura" }));
    await waitFor(() => expect(api.payInvoice.mock.calls[0]![2]).toMatchObject({ amountCents: 20_000 }));
  });

  it("estorna um pagamento da fatura e troca de fatura pelo seletor", async () => {
    api.getInvoice.mockResolvedValue(
      detail({
        invoice: invoice({ status: "paid", paidTotal: 50_000, remaining: 0, unpaidCount: 0, paidOn: "2031-03-18" }),
        payments: [{ id: "pay1", payerAccountId: "bank1", amountCents: 50_000, paidOn: "2031-03-18", legacy: false }],
      }),
    );
    api.undoInvoicePayment.mockResolvedValue(invoice());
    open("/financeiro?aba=cartoes");
    expect(screen.queryByRole("button", { name: "Pagar fatura" })).toBeNull();
    fireEvent.click(await screen.findByRole("button", { name: /Estornar pagamento de R\$\s500,00/ }));
    const dialog = await screen.findByRole("dialog", { name: "Estornar o pagamento?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Estornar" }));
    await waitFor(() => expect(api.undoInvoicePayment).toHaveBeenCalledWith("card1", "2031-03", "pay1"));

    const picker = screen.getByRole("group", { name: "Escolher fatura" });
    fireEvent.click(within(picker).getAllByRole("button")[0]!);
    await waitFor(() => expect(api.getInvoice).toHaveBeenLastCalledWith("card1", "2031-02"));
  });

  it("estorna uma compra (total ou parcial) como crédito na fatura", async () => {
    api.refundPurchase.mockResolvedValue();
    open("/financeiro?aba=cartoes");
    const launch = await screen.findByRole("button", { name: "Lançar estorno" });
    await waitFor(() => expect((launch as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(launch);
    const dialog = await screen.findByRole("dialog", { name: "Estornar compra" });
    expect(within(dialog).getByText(/Não conta como receita/)).toBeTruthy();
    fireEvent.change(within(dialog).getByLabelText("Valor estornado"), { target: { value: "10000" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Estornar" }));
    await waitFor(() => expect(api.refundPurchase).toHaveBeenCalledTimes(1));
    expect(api.refundPurchase.mock.calls[0]![0]).toBe("p1");
    expect(api.refundPurchase.mock.calls[0]![1]).toMatchObject({ amountCents: 10_000 });
  });

  it("edita uma compra direto na fatura do cartão", async () => {
    api.updateEntry.mockResolvedValue(entry({ id: "p1", description: "Notebook novo" }));
    open("/financeiro?aba=cartoes");
    fireEvent.click(await screen.findByRole("button", { name: /Notebook/ }));
    const dialog = await screen.findByRole("dialog");
    const description = within(dialog).getByLabelText("Descrição") as HTMLInputElement;
    expect(description.value).toBe("Notebook");
    fireEvent.change(description, { target: { value: "Notebook novo" } });
    fireEvent.click(within(dialog).getByRole("button", { name: /Salvar/ }));
    await waitFor(() => expect(api.updateEntry).toHaveBeenCalledTimes(1));
    expect(api.updateEntry.mock.calls[0]![0]).toBe("p1");
  });

  it("cadastra cartão com fechamento, vencimento e limite — e bloqueia dia inválido", async () => {
    api.listCards.mockResolvedValue([]);
    api.createAccount.mockResolvedValue(CARD);
    open("/financeiro?aba=cartoes");
    fireEvent.click(await screen.findByRole("button", { name: "+ Conta ou cartão" }));
    const form = await screen.findByRole("dialog", { name: "Nova conta ou cartão" });
    fireEvent.change(within(form).getByLabelText("Tipo"), { target: { value: "cartao" } });
    fireEvent.change(within(form).getByLabelText("Nome"), { target: { value: "Inter PF" } });
    fireEvent.change(within(form).getByLabelText("Perfil"), { target: { value: PF_ID } });
    fireEvent.change(within(form).getByLabelText("Dia do fechamento"), { target: { value: "30" } });
    expect((within(form).getByRole("button", { name: "Cadastrar cartão" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(within(form).getByLabelText("Dia do fechamento"), { target: { value: "25" } });
    fireEvent.change(within(form).getByLabelText("Dia do vencimento"), { target: { value: "5" } });
    fireEvent.change(within(form).getByLabelText("Limite"), { target: { value: "800000" } });
    fireEvent.click(within(form).getByRole("button", { name: "Cadastrar cartão" }));
    await waitFor(() => expect(api.createAccount).toHaveBeenCalledTimes(1));
    expect(api.createAccount.mock.calls[0]![0]).toEqual({
      name: "Inter PF",
      profileId: PF_ID,
      kind: "cartao",
      closingDay: 25,
      dueDay: 5,
      creditLimitCents: 800000,
    });
  });

  it("compra no cartão nasce 'a pagar' e mostra em que fatura cai", async () => {
    open("/financeiro?aba=cartoes");
    fireEvent.click(await screen.findByRole("button", { name: "+ Compra no cartão" }));
    const dialog = await screen.findByRole("dialog", { name: "Novo lançamento" });
    await waitFor(() =>
      expect((within(dialog).getByLabelText("Conta ou cartão") as HTMLSelectElement).value).toBe("card1"),
    );
    expect(within(dialog).queryByLabelText("Já está pago")).toBeNull();
    fireEvent.change(within(dialog).getByLabelText("Data"), { target: { value: "2031-03-11" } });
    expect(within(dialog).getByText(/entra na fatura que vence em 20\/04\/2031/)).toBeTruthy();
    fireEvent.change(within(dialog).getByLabelText("Data"), { target: { value: "2031-03-10" } });
    expect(within(dialog).getByText(/vence em 20\/03\/2031/)).toBeTruthy();
    fireEvent.change(within(dialog).getByLabelText("Forma"), { target: { value: "months" } });
    expect(within(dialog).getByLabelText("Parcelas")).toBeTruthy();
    expect(within(dialog).getByLabelText("Valor de cada parcela")).toBeTruthy();
  });
});

// ---------------------------------------------------------------------------------------------
// Fixo, edição de série e cadastros editáveis / desarquivar
// ---------------------------------------------------------------------------------------------

describe("Lançamento fixo e edição de série", () => {
  async function openForm() {
    await openMonth();
    fireEvent.click(screen.getByRole("button", { name: "+ Lançar" }));
    return await screen.findByRole("dialog", { name: "Novo lançamento" });
  }

  it("repetição 'recorrente' envia a regra (sem número de meses) e explica como parar", async () => {
    api.createEntries.mockResolvedValue([entry()]);
    const dialog = await openForm();
    fireEvent.change(within(dialog).getByLabelText("Descrição"), { target: { value: "Aluguel do escritório" } });
    fireEvent.change(within(dialog).getByLabelText("Valor"), { target: { value: "250000" } });
    fireEvent.change(within(dialog).getByLabelText("Forma"), { target: { value: "recurring" } });
    expect(within(dialog).queryByLabelText("Meses")).toBeNull();
    expect(within(dialog).getByText(/Para parar, encerre em Planejamento/)).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(api.createEntries).toHaveBeenCalledTimes(1));
    expect(api.createEntries.mock.calls[0]![0]).toMatchObject({
      recurrence: { frequency: "monthly", mode: "auto" },
      repeatMonths: 1,
      amountCents: 250000,
    });
  });

  it("por padrão cria lançamento único e 'salvar e lançar outro' mantém o painel", async () => {
    api.createEntries.mockResolvedValue([entry()]);
    const dialog = await openForm();
    fireEvent.change(within(dialog).getByLabelText("Descrição"), { target: { value: "Café" } });
    fireEvent.change(within(dialog).getByLabelText("Valor"), { target: { value: "1000" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Salvar e lançar outro" }));
    await waitFor(() => expect(api.createEntries).toHaveBeenCalledTimes(1));
    expect(api.createEntries.mock.calls[0]![0]).toMatchObject({ repeatMonths: 1 });
    expect(api.createEntries.mock.calls[0]![0]).not.toHaveProperty("recurrence");
    await waitFor(() => expect((within(dialog).getByLabelText("Descrição") as HTMLInputElement).value).toBe(""));
  });

  async function editEntry(over: Partial<FinEntry> = {}) {
    api.listEntries.mockResolvedValue({ items: [entry(over)], total: 1, page: 1, pageSize: 200 });
    const list = await openMonth();
    fireEvent.click(within(list).getByRole("button", { name: /^Ferramentas|^Mercado/ }));
    return await screen.findByRole("dialog", { name: "Editar despesa" });
  }

  const SERIES = { recurrenceId: "r1", installmentNo: 2, installmentTotal: 6 };

  it("editar item de série mostra onde aplicar e usa 'só esta' por padrão", async () => {
    api.updateEntry.mockResolvedValue(entry());
    const dialog = await editEntry(SERIES);
    expect((within(dialog).getByLabelText("Só esta") as HTMLInputElement).checked).toBe(true);
    fireEvent.click(within(dialog).getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(api.updateEntry).toHaveBeenCalledTimes(1));
    expect(api.updateEntry.mock.calls[0]![2]).toBe("this");
  });

  it.each([
    ["Esta e as próximas", "future"],
    ["Todas da série", "all"],
  ])("escolhendo '%s' envia apply=%s e avisa quantos mudaram", async (label, apply) => {
    api.updateEntry.mockResolvedValue(entry({ affected: 4 }));
    const dialog = await editEntry(SERIES);
    fireEvent.click(within(dialog).getByLabelText(label));
    fireEvent.click(within(dialog).getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(api.updateEntry.mock.calls[0]?.[2]).toBe(apply));
    expect(await screen.findByText("4 lançamentos atualizados")).toBeTruthy();
  });

  it("muda a repetição na edição", async () => {
    api.updateEntry.mockResolvedValue(entry());
    api.setRecurrence.mockResolvedValue(entry());
    const dialog = await editEntry();
    fireEvent.change(within(dialog).getByLabelText("Repetição"), { target: { value: "monthly" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(api.setRecurrence).toHaveBeenCalledWith("e1", { frequency: "monthly", mode: "auto" }));
  });

  it("compra de cartão filtrada mostra a fatura e não tem baixa própria", async () => {
    api.listAccounts.mockResolvedValue([CARD]);
    api.listEntries.mockResolvedValue({
      items: [entry({ id: "k1", description: "Mercado cartão", accountId: "card1", invoiceRef: "2031-04" })],
      total: 1, page: 1, pageSize: 200,
    });
    const region = await openMonth();
    expect(within(region).getByText(/Só há compras no cartão neste mês/)).toBeTruthy();
    fireEvent.change(within(region).getByLabelText("Buscar"), { target: { value: "mercado" } });
    expect(await within(region).findByText(/fatura 04\/2031/)).toBeTruthy();
    expect(within(region).queryByRole("button", { name: /^Pagar Mercado/ })).toBeNull();
    fireEvent.click(within(region).getByRole("button", { name: /^Mercado cartão/ }));
    const dialog = await screen.findByRole("dialog", { name: "Editar despesa" });
    expect(within(dialog).queryByRole("button", { name: "Marcar como paga" })).toBeNull();
  });

  it("lançamento avulso edita direto, sem escopo", async () => {
    api.updateEntry.mockResolvedValue(entry());
    const dialog = await editEntry();
    expect(within(dialog).queryByText("Aplicar a alteração em")).toBeNull();
    fireEvent.click(within(dialog).getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(api.updateEntry).toHaveBeenCalledTimes(1));
  });
});

describe("Abas e fuso", () => {
  it("setas, Home e End movem a seleção das abas (padrão WAI-ARIA)", async () => {
    open("/financeiro");
    const mes = await screen.findByRole("tab", { name: "Mês" });
    expect(mes.getAttribute("tabindex")).toBe("0");
    fireEvent.keyDown(mes, { key: "ArrowRight" });
    const contas = screen.getByRole("tab", { name: "Contas e cartões" });
    await waitFor(() => expect(contas.getAttribute("aria-selected")).toBe("true"));
    expect(document.activeElement).toBe(contas);
    fireEvent.keyDown(contas, { key: "End" });
    await waitFor(() => expect(screen.getByRole("tab", { name: "Dívidas" }).getAttribute("aria-selected")).toBe("true"));
    fireEvent.keyDown(screen.getByRole("tab", { name: "Dívidas" }), { key: "ArrowRight" });
    await waitFor(() => expect(screen.getByRole("tab", { name: "Mês" }).getAttribute("aria-selected")).toBe("true"));
  });

  it.each([
    ["painel", "Mês"],
    ["lancamentos", "Mês"],
    ["cartoes", "Contas e cartões"],
  ])("o link antigo ?aba=%s abre %s", async (aba, tab) => {
    open(`/financeiro?aba=${aba}`);
    expect((await screen.findByRole("tab", { name: tab })).getAttribute("aria-selected")).toBe("true");
  });

  it("'hoje' usa o fuso de São Paulo, não o do navegador", () => {
    // 01:30 UTC do dia 1º ainda é 22:30 do dia anterior em São Paulo
    expect(todayIso(new Date("2031-03-01T01:30:00Z"))).toBe("2031-02-28");
    expect(currentMonth(new Date("2031-03-01T01:30:00Z"))).toBe("2031-02");
    expect(todayIso(new Date("2031-03-01T12:00:00Z"))).toBe("2031-03-01");
  });
});

describe("Perfis", () => {
  it("cria um perfil novo, renomeia e arquiva", async () => {
    api.createProfile.mockResolvedValue({ id: "p-3", name: "Loja", kind: "pj", archived: false, taxProvisionBps: null });
    api.updateProfile.mockResolvedValue(PROFILES[0]!);
    open("/financeiro?aba=categorias");
    fireEvent.click(await screen.findByRole("button", { name: "+ Perfil" }));
    let dialog = await screen.findByRole("dialog", { name: "Novo perfil" });
    fireEvent.change(within(dialog).getByLabelText("Nome"), { target: { value: "Loja" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Adicionar perfil" }));
    await waitFor(() => expect(api.createProfile).toHaveBeenCalledWith({ name: "Loja", kind: "pj" }));
    fireEvent.click(await screen.findByRole("button", { name: "Editar perfil Pessoa Física" }));
    dialog = await screen.findByRole("dialog", { name: "Perfil Pessoa Física" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Arquivar" }));
    await waitFor(() => expect(api.updateProfile).toHaveBeenCalledWith(PF_ID, { archived: true }));
    fireEvent.click(await screen.findByRole("button", { name: "Editar perfil Pessoa Física" }));
    dialog = await screen.findByRole("dialog", { name: "Perfil Pessoa Física" });
    fireEvent.change(within(dialog).getByLabelText("Nome"), { target: { value: "Pessoal" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(api.updateProfile).toHaveBeenCalledWith(PF_ID, { name: "Pessoal" }));
  });

  it("define a provisão gerencial de impostos num modal (sem window.prompt) e valida o intervalo", async () => {
    api.updateProfile.mockResolvedValue(PROFILES[1]!);
    const prompt = vi.spyOn(window, "prompt");
    open("/financeiro?aba=categorias");
    fireEvent.click(await screen.findByRole("button", { name: /Editar perfil GSM/ }));
    const dialog = await screen.findByRole("dialog", { name: /Perfil GSM/ });
    const input = within(dialog).getByLabelText(/Provisão de impostos sobre/);
    const save = within(dialog).getByRole("button", { name: "Salvar" }) as HTMLButtonElement;
    fireEvent.change(input, { target: { value: "150" } });
    expect(save.disabled).toBe(true);
    fireEvent.change(input, { target: { value: "6,5" } });
    expect(save.disabled).toBe(false);
    fireEvent.click(save);
    await waitFor(() => expect(api.updateProfile).toHaveBeenCalledWith(PJ_ID, { taxProvisionBps: 650 }));
    expect(prompt).not.toHaveBeenCalled();
  });

  it("com um perfil escolhido, categorias e contas mostram só as dele", async () => {
    open("/financeiro?aba=categorias");
    await screen.findByRole("region", { name: "Categorias" });
    expect(screen.getByText("Moradia")).toBeTruthy();
    fireEvent.change(screen.getAllByLabelText("Perfil")[0]!, { target: { value: PJ_ID } });
    await waitFor(() => expect(screen.queryByText("Moradia")).toBeNull());
    expect(screen.getByText("Ferramentas e software")).toBeTruthy();
  });

  it("a exportação pede a senha antes de baixar", async () => {
    api.reauth.mockResolvedValue("tok");
    api.exportCsv.mockResolvedValue(new Blob(["x"]));
    URL.createObjectURL = vi.fn(() => "blob:x");
    URL.revokeObjectURL = vi.fn();
    await openMonth();
    fireEvent.click(screen.getByRole("button", { name: "Exportar CSV" }));
    const dialog = await screen.findByRole("dialog", { name: "Exportar CSV" });
    fireEvent.change(within(dialog).getByLabelText("Senha"), { target: { value: "segredo" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Exportar" }));
    await waitFor(() => expect(api.reauth).toHaveBeenCalledWith("segredo"));
    await waitFor(() => expect(api.exportCsv).toHaveBeenCalledTimes(1));
    expect(api.exportCsv.mock.calls[0]![1]).toBe("tok");
  });
});

describe("Cadastros: editar e desarquivar", () => {
  const ARCHIVED: FinCategory = {
    id: "c-old",
    profileId: PF_ID,
    name: "Cursos antigos",
    kind: "expense",
    scope: "pf",
    color: "#a78bfa",
    monthlyBudgetCents: null,
    archived: true,
    budgetRollover: false,
    costBehavior: null,
  };

  beforeEach(() => {
    api.listCategories.mockResolvedValue([...CATEGORIES, ARCHIVED]);
  });

  it("edita nome e orçamento da categoria (o perfil não muda)", async () => {
    api.updateCategory.mockResolvedValue(CATEGORIES[0]!);
    open("/financeiro?aba=categorias");
    fireEvent.click(await screen.findByRole("button", { name: "Editar Ferramentas e software" }));
    const dialog = await screen.findByRole("dialog", { name: "Editar categoria" });
    fireEvent.change(within(dialog).getByLabelText("Nome"), { target: { value: "Software e apps" } });
    expect(within(dialog).queryByLabelText("Vale para")).toBeNull();
    fireEvent.change(within(dialog).getByLabelText("Orçamento mensal"), { target: { value: "35000" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(api.updateCategory).toHaveBeenCalledTimes(1));
    expect(api.updateCategory.mock.calls[0]).toEqual([
      "c-soft",
      { name: "Software e apps", color: "#4aa3ff", monthlyBudgetCents: 35000, budgetRollover: false },
    ]);
  });

  it("categoria arquivada fica numa seção própria e pode ser desarquivada", async () => {
    api.updateCategory.mockResolvedValue(ARCHIVED);
    open("/financeiro?aba=categorias");
    expect(await screen.findByRole("button", { name: "Editar Moradia" })).toBeTruthy();
    expect(screen.queryByText("Cursos antigos")).toBeNull(); // escondida até abrir "Arquivadas"
    fireEvent.click(screen.getByRole("button", { name: "Arquivadas (1)" }));
    fireEvent.click(await screen.findByRole("button", { name: "Desarquivar Cursos antigos" }));
    await waitFor(() => expect(api.updateCategory).toHaveBeenCalledWith("c-old", { archived: false }));
  });

  it("edita conta e desarquiva conta", async () => {
    const acc = { ...CARD, id: "a1", name: "Banco PJ", kind: "conta" as const, closingDay: null, dueDay: null, creditLimitCents: null };
    const old = { ...acc, id: "a2", name: "Conta velha", archived: true };
    api.listAccounts.mockResolvedValue([acc, old]);
    api.updateAccount.mockResolvedValue(acc);
    open("/financeiro?aba=categorias");
    fireEvent.click(await screen.findByRole("button", { name: "Editar Banco PJ" }));
    const dialog = await screen.findByRole("dialog", { name: "Editar conta" });
    fireEvent.change(within(dialog).getByLabelText("Nome"), { target: { value: "Banco Inter PJ" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(api.updateAccount).toHaveBeenCalledWith("a1", { name: "Banco Inter PJ" }));
    const sections = screen.getAllByRole("button", { name: "Arquivadas (1)" }); // categorias, contas
    fireEvent.click(sections[sections.length - 1]!);
    fireEvent.click(await screen.findByRole("button", { name: "Desarquivar Conta velha" }));
    await waitFor(() => expect(api.updateAccount).toHaveBeenCalledWith("a2", { archived: false }));
  });

  it("edita fechamento, vencimento e limite do cartão", async () => {
    api.listCards.mockResolvedValue([overview()]);
    api.listAccounts.mockResolvedValue([CARD]);
    api.listInvoices.mockResolvedValue([invoice()]);
    api.getInvoice.mockResolvedValue(detail());
    api.updateAccount.mockResolvedValue(CARD);
    open("/financeiro?aba=cartoes");
    fireEvent.click(await screen.findByRole("button", { name: "Editar cartão" }));
    const dialog = await screen.findByRole("dialog", { name: "Editar cartão" });
    fireEvent.change(within(dialog).getByLabelText("Dia do fechamento"), { target: { value: "5" } });
    fireEvent.change(within(dialog).getByLabelText("Dia do vencimento"), { target: { value: "15" } });
    fireEvent.change(within(dialog).getByLabelText("Limite"), { target: { value: "900000" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(api.updateAccount).toHaveBeenCalledTimes(1));
    expect(api.updateAccount.mock.calls[0]).toEqual([
      "card1",
      { name: "Nubank PJ", closingDay: 5, dueDay: 15, creditLimitCents: 900000 },
    ]);
  });
});
