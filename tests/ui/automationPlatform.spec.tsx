// Plataforma de automações n8n (ADR 0015 do backend) — telas novas com os componentes REAIS
// (jsdom). Os serviços são substituídos: nada aqui chama a API, o n8n ou a rede.
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../src/services/AutomationPlatformService", () => ({
  automationPlatformService: {
    listInstances: vi.fn(),
    usage: vi.fn(),
    listRuns: vi.fn(),
    contract: vi.fn(),
    cycles: vi.fn(),
    conversations: vi.fn(),
    conversationMessages: vi.fn(),
    listSensitive: vi.fn(),
    revealSensitive: vi.fn(),
    anonymizeSensitive: vi.fn(),
  },
}));

import { ContractedServices } from "../../src/components/automations/ContractedServices";
import { SensitiveRecords } from "../../src/components/leads/SensitiveRecords";
import { automationPlatformService } from "../../src/services/AutomationPlatformService";
import type { TenantInstance, UsageCycle } from "../../src/types/automationPlatform";
import { ADMIN, renderApp } from "./support/harness";

const api = vi.mocked(automationPlatformService);

afterEach(cleanup);

const instance = (extra: Partial<TenantInstance> = {}): TenantInstance => ({
  id: "a1",
  display_name: "Chatbot do site",
  status: "active",
  description: "Atende visitantes e qualifica interessados.",
  category: "chat",
  service_kind: "chatbot",
  updated_at: "2026-10-31T12:00:00Z",
  ...extra,
});

const cycle = (extra: Partial<UsageCycle> = {}): UsageCycle => ({
  cycle_start: "2026-10-03T03:00:00Z",
  cycle_end: "2026-11-02T03:00:00Z",
  next_renewal: "2026-11-02T03:00:00Z",
  base_limit: 100,
  extra_limit: 20,
  limit: 120,
  used: 41,
  reserved: 1,
  balance: 78,
  percent_used: 35,
  ...extra,
});

describe("Serviços contratados (somente leitura)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.usage.mockResolvedValue([]);
    api.contract.mockResolvedValue({
      reference: "CT-2026-01",
      starts_on: "2026-10-03",
      ends_on: "2027-10-02",
      status: "active",
      in_force: true,
      service_starts_on: "2026-10-03",
      service_status: "active",
    });
    api.cycles.mockResolvedValue([
      cycle(),
      cycle({ cycle_start: "2026-09-03T03:00:00Z", used: 90 }),
    ]);
  });

  it("mostra contrato, ciclo da franquia (base + extras) e nenhum botão de configuração", async () => {
    api.listInstances.mockResolvedValue([instance()]);
    renderApp(<ContractedServices />, { user: ADMIN });

    expect(await screen.findByText("Chatbot do site")).toBeTruthy();
    expect(await screen.findByText(/CT-2026-01 · Ativo/)).toBeTruthy();
    expect(screen.getByText("03/10/2026 a 02/10/2027")).toBeTruthy();
    expect(await screen.findByText(/41 de 120/)).toBeTruthy();
    expect(screen.getByText(/franquia 100 \+ 20 extras/)).toBeTruthy();
    expect(screen.getByText("saldo 78")).toBeTruthy();
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("35");
    for (const name of ["Pausar", "Ativar", "Salvar parâmetros", "Executar agora"]) {
      expect(screen.queryByRole("button", { name })).toBeNull();
    }
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("contrato fora da vigência avisa que o serviço fica parado", async () => {
    api.listInstances.mockResolvedValue([instance({ service_kind: "report_daily" })]);
    api.contract.mockResolvedValue({
      reference: "CT-1",
      starts_on: "2025-01-01",
      ends_on: "2025-12-31",
      status: "active",
      in_force: false,
      service_starts_on: "2025-01-01",
      service_status: "active",
    });
    api.cycles.mockResolvedValue([]);
    renderApp(<ContractedServices />, { user: ADMIN });
    expect(await screen.findByText(/não está vigente/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Conversas" })).toBeNull(); // só no chatbot
  });

  it("lista as conversas do chatbot com filtros e abre a transcrição", async () => {
    api.listInstances.mockResolvedValue([instance()]);
    api.conversations.mockResolvedValue({
      items: [
        {
          id: "c1",
          contact: "Maria",
          lead_id: null,
          handling: "human",
          handoff_requested_at: "2026-10-31T12:05:00Z",
          started_at: "2026-10-31T12:00:00Z",
          last_message_at: "2026-10-31T12:06:00Z",
          last_preview: "Quero falar com alguém",
          message_count: 4,
        },
      ],
      total: 1,
      page: 1,
      page_size: 20,
    });
    api.conversationMessages.mockResolvedValue([
      { id: "m1", author: "visitor", text: "Oi", at: "2026-10-31T12:00:00Z" },
      { id: "m2", author: "bot", text: "Olá! Como posso ajudar?", at: "2026-10-31T12:00:05Z" },
    ]);
    renderApp(<ContractedServices />, { user: ADMIN });
    fireEvent.click(await screen.findByRole("button", { name: "Conversas" }));
    expect(await screen.findByText("Maria")).toBeTruthy();
    expect(screen.getByText(/Com a equipe · pediu atendimento/)).toBeTruthy();

    fireEvent.change(screen.getByLabelText("Situação"), { target: { value: "bot" } });
    fireEvent.click(screen.getByRole("button", { name: "Filtrar" }));
    await waitFor(() =>
      expect(api.conversations).toHaveBeenLastCalledWith(
        "a1",
        expect.objectContaining({ handling: "bot" }),
        1,
      ),
    );

    fireEvent.click(screen.getByRole("button", { name: "Abrir" }));
    expect(await screen.findByText("Olá! Como posso ajudar?")).toBeTruthy();
    expect(api.conversationMessages).toHaveBeenCalledWith("a1", "c1");
  });
});

describe("Dados protegidos no lead", () => {
  beforeEach(() => vi.clearAllMocks());

  const record = {
    id: "s1",
    kind: "cpf" as const,
    masked: "***.***.***-25",
    purpose: "insurance_renewal",
    channel: "webchat" as const,
    consent_text_version: "v1",
    consent_at: "2026-10-31T12:00:00Z",
    retention_until: "2027-01-29T12:00:00Z",
    created_at: "2026-10-31T12:00:00Z",
    anonymized_at: null,
  };

  it("mostra mascarado e revela sob pedido (auditado no backend)", async () => {
    api.listSensitive.mockResolvedValue([record]);
    api.revealSensitive.mockResolvedValue({ ...record, value: "52998224725" });
    renderApp(<SensitiveRecords leadId="l1" canAnonymize={false} readOnly={false} />);
    expect(await screen.findByText("***.***.***-25")).toBeTruthy();
    expect(screen.getByText(/Renovação de seguro/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Anonimizar" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Mostrar" }));
    expect(await screen.findByText("529.982.247-25")).toBeTruthy();
    expect(api.revealSensitive).toHaveBeenCalledWith("s1");
  });

  it("sessão de suporte não revela nem anonimiza", async () => {
    api.listSensitive.mockResolvedValue([record]);
    renderApp(<SensitiveRecords leadId="l1" canAnonymize readOnly />);
    expect(await screen.findByText("***.***.***-25")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Mostrar" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Anonimizar" })).toBeNull();
  });

  it("lead sem registro não mostra a seção", async () => {
    api.listSensitive.mockResolvedValue([]);
    renderApp(<SensitiveRecords leadId="l1" canAnonymize readOnly={false} />);
    await waitFor(() => expect(api.listSensitive).toHaveBeenCalled());
    expect(screen.queryByText("Dados protegidos")).toBeNull();
  });
});
