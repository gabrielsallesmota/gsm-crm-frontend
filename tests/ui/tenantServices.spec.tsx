// Plataforma GSM → Organizações → [Empresa] → Contratos e serviços, com os componentes REAIS
// (jsdom). Serviços substituídos: nada chama a API nem o n8n.
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../src/hooks/usePlatform", () => ({
  useOrganization: () => ({
    data: {
      organization: { id: "o1", name: "Corretora Exemplo" },
      tenants: [{ id: "t9", name: "Corretora Exemplo", features: { automations: true } }],
    },
    loading: false,
    error: null,
    notImplemented: false,
    reload: vi.fn(),
  }),
}));
vi.mock("../../src/services/AutomationPlatformService", () => ({
  automationPlatformService: {
    listTenantInstances: vi.fn(),
    listContracts: vi.fn(),
    createContract: vi.fn(),
    changeContractStatus: vi.fn(),
    renewContract: vi.fn(),
    platformCycles: vi.fn(),
    changeFranchise: vi.fn(),
    grantExtra: vi.fn(),
    listAgents: vi.fn(),
    contractHistory: vi.fn(),
  },
}));
vi.mock("../../src/services/AutomationsService", () => ({
  automationsService: { listForTenant: vi.fn(), updateForTenant: vi.fn() },
}));
vi.mock("../../src/services/NotificationsService", () => ({
  notificationsService: { getTenantSettings: vi.fn(), updateTenantSettings: vi.fn() },
}));

import { TenantServicesPage } from "../../src/platform/TenantServicesPage";
import { automationPlatformService } from "../../src/services/AutomationPlatformService";
import type { PlatformInstance, ServiceContract } from "../../src/types/automationPlatform";
import { STAFF, renderApp } from "./support/harness";

const api = vi.mocked(automationPlatformService);

afterEach(cleanup);

const chatbot = {
  id: "i1",
  tenant_id: "t9",
  display_name: "Chatbot do site",
  status: "active",
  definition: { service_kind: "chatbot", action_scopes: ["chat.reply"] },
  config: {},
  public_key: null,
  allowed_origins: [],
  row_version: 1,
  created_at: "2026-10-01T00:00:00Z",
  updated_at: "2026-10-01T00:00:00Z",
  quotas: [{ metric: "conversations", period: "cycle", limit: 100, on_exceed: "fallback" }],
  secrets: [],
} as unknown as PlatformInstance;

const contract = (extra: Partial<ServiceContract> = {}): ServiceContract => ({
  id: "c1",
  reference: "CT-2026-01",
  starts_on: "2026-10-03",
  ends_on: "2027-10-02",
  status: "active",
  in_force: true,
  renewal_terms: "Renovação manual anual",
  amount_cents: 150000,
  billing_period: "monthly",
  notes: "Desconto no primeiro mês",
  row_version: 2,
  created_at: "2026-10-01T00:00:00Z",
  updated_at: "2026-10-01T00:00:00Z",
  services: [
    {
      id: "s1",
      contract_id: "c1",
      tenant_automation_id: "i1",
      service_starts_on: "2026-10-03",
      status: "active",
      row_version: 1,
    },
  ],
  ...extra,
});

const open = () =>
  renderApp(
    <Routes>
      <Route
        path="/platform/organizations/:id/tenants/:tenantId/services"
        element={<TenantServicesPage />}
      />
    </Routes>,
    { user: STAFF, route: "/platform/organizations/o1/tenants/t9/services" },
  );

describe("Contratos e serviços (Plataforma GSM)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.listTenantInstances.mockResolvedValue([chatbot]);
    api.listContracts.mockResolvedValue([contract()]);
    api.platformCycles.mockResolvedValue([]);
    api.listAgents.mockResolvedValue([]);
  });

  it("mostra o contrato com valor e observações internas e o serviço vinculado", async () => {
    open();
    expect(await screen.findByRole("heading", { name: /CT-2026-01/ })).toBeTruthy();
    expect(screen.getByText("03/10/2026 a 02/10/2027")).toBeTruthy();
    expect(screen.getByText(/R\$\s?1\.500,00 · Mensal/)).toBeTruthy();
    expect(screen.getByText("Desconto no primeiro mês")).toBeTruthy();
    expect(await screen.findByText(/Chatbot do site · desde 03\/10\/2026 · Ativo/)).toBeTruthy();
  });

  it("suspender o contrato pede motivo e manda a versão lida", async () => {
    api.changeContractStatus.mockResolvedValue(contract({ status: "suspended", row_version: 3 }));
    open();
    const panel = (await screen.findByRole("heading", { name: /CT-2026-01/ })).closest("section")!;
    fireEvent.click(within(panel).getByRole("button", { name: "Suspender" }));
    const dialog = await screen.findByRole("dialog");
    const confirm = within(dialog).getByRole("button", { name: "Confirmar" }) as HTMLButtonElement;
    expect(confirm.disabled).toBe(true); // sem motivo não vai
    fireEvent.change(within(dialog).getByRole("textbox"), { target: { value: "Inadimplência" } });
    fireEvent.click(confirm);
    await waitFor(() =>
      expect(api.changeContractStatus).toHaveBeenCalledWith("t9", "c1", {
        status: "suspended",
        row_version: 2,
        reason: "Inadimplência",
      }),
    );
  });

  it("renovação é manual: novo término + motivo", async () => {
    api.renewContract.mockResolvedValue(contract({ ends_on: "2028-10-02", row_version: 3 }));
    open();
    const panel = (await screen.findByRole("heading", { name: /CT-2026-01/ })).closest("section")!;
    fireEvent.click(within(panel).getByRole("button", { name: "Renovar" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Novo término"), {
      target: { value: "2028-10-02" },
    });
    fireEvent.change(within(dialog).getAllByRole("textbox")[0]!, {
      target: { value: "Renovado por 1 ano" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Confirmar" }));
    await waitFor(() =>
      expect(api.renewContract).toHaveBeenCalledWith("t9", "c1", {
        ends_on: "2028-10-02",
        row_version: 2,
        reason: "Renovado por 1 ano",
      }),
    );
  });

  it("franquia: mudança para o próximo ciclo e extras só do ciclo atual, sempre com motivo", async () => {
    api.platformCycles.mockResolvedValue([
      {
        cycle_start: "2026-10-03T03:00:00Z",
        cycle_end: "2026-11-02T03:00:00Z",
        next_renewal: "2026-11-02T03:00:00Z",
        base_limit: 100,
        extra_limit: 0,
        limit: 100,
        used: 95,
        reserved: 0,
        balance: 5,
        percent_used: 95,
      },
    ]);
    api.changeFranchise.mockResolvedValue(null);
    api.grantExtra.mockResolvedValue({} as never);
    open();
    fireEvent.click(await screen.findByRole("tab", { name: "Franquias" }));
    expect(await screen.findByText(/95 de 100/)).toBeTruthy();

    fireEvent.change(screen.getByLabelText("Franquia base de conversas por ciclo"), {
      target: { value: "200" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Alterar franquia" }));
    let dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/a partir do próximo ciclo/)).toBeTruthy();
    fireEvent.change(within(dialog).getByRole("textbox"), {
      target: { value: "Upgrade de plano" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Confirmar" }));
    await waitFor(() =>
      expect(api.changeFranchise).toHaveBeenCalledWith("t9", "i1", {
        base_limit: 200,
        effect: "next_cycle",
        on_exceed: "fallback",
        reason: "Upgrade de plano",
      }),
    );

    fireEvent.change(screen.getByLabelText("Conversas extras neste ciclo"), {
      target: { value: "30" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Liberar extras" }));
    dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/Não acumulam/)).toBeTruthy();
    fireEvent.change(within(dialog).getByRole("textbox"), { target: { value: "Campanha" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Confirmar" }));
    await waitFor(() =>
      expect(api.grantExtra).toHaveBeenCalledWith("t9", "i1", { quantity: 30, reason: "Campanha" }),
    );
  });
});
