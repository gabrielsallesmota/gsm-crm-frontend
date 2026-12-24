// FASE 0 — links profundos e estados vazios da lista de Leads (F-35): `?novo=1` e o caminho para a
// importação. Caracterização; o formulário completo de "Novo lead" fica como cobertura parcial.
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../src/services/PipelinesService", () => ({ pipelinesService: { list: vi.fn() } }));
vi.mock("../../src/services/LeadsService", () => ({
  leadsService: { list: vi.fn(), create: vi.fn(), listMessageTemplates: vi.fn(), findDuplicatePhone: vi.fn() },
}));
vi.mock("../../src/services/UsersService", () => ({ usersService: { directory: vi.fn() } }));
vi.mock("../../src/services/TagsService", () => ({ tagsService: { list: vi.fn() } }));

import { LeadsPage } from "../../src/pages/LeadsPage";
import { leadsService } from "../../src/services/LeadsService";
import { pipelinesService } from "../../src/services/PipelinesService";
import { tagsService } from "../../src/services/TagsService";
import { usersService } from "../../src/services/UsersService";
import { ApiError } from "../../src/types/common";
import { VENDEDOR, makeLead, makePipeline, page, renderApp } from "./support/harness";

afterEach(cleanup);

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(pipelinesService.list).mockResolvedValue([makePipeline()]);
  vi.mocked(usersService.directory).mockResolvedValue([{ id: "u-admin", name: "Ana Admin", role: "admin" as const }]);
  vi.mocked(tagsService.list).mockResolvedValue([]);
  vi.mocked(leadsService.listMessageTemplates).mockResolvedValue([]);
  vi.mocked(leadsService.list).mockResolvedValue(page([makeLead()]));
});

describe("F-35 links profundos da lista de leads", () => {
  it("?novo=1 abre o cadastro de lead já na primeira renderização", async () => {
    renderApp(<LeadsPage />, { route: "/leads?novo=1" });
    expect(await screen.findByRole("dialog", { name: "Novo lead" })).toBeTruthy();
  });

  it("sem ?novo=1 o cadastro NÃO abre", async () => {
    renderApp(<LeadsPage />, { route: "/leads" });
    await screen.findByText("Maria Souza");
    expect(screen.queryByRole("dialog", { name: "Novo lead" })).toBeNull();
  });

  it("fechar o cadastro remove o parâmetro e não reabre", async () => {
    renderApp(<LeadsPage />, { route: "/leads?novo=1" });
    const dialog = await screen.findByRole("dialog", { name: "Novo lead" });
    fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Novo lead" })).toBeNull());
    expect(dialog.isConnected).toBe(false);
  });
});

describe("F-35 estados da lista", () => {
  it("lista vazia sem filtros: orienta com 'Adicionar lead' e 'Importar planilha'", async () => {
    vi.mocked(leadsService.list).mockResolvedValue(page([]));
    renderApp(<LeadsPage />, { route: "/leads" });
    expect(await screen.findByText("Nenhum lead ainda")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Adicionar lead" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Importar planilha" })).toBeTruthy();
  });

  it("'Configurar integração' só para quem gerencia integrações (admin), não para vendedor", async () => {
    vi.mocked(leadsService.list).mockResolvedValue(page([]));
    renderApp(<LeadsPage />, { route: "/leads" });
    expect(await screen.findByRole("button", { name: "Configurar integração" })).toBeTruthy();
    cleanup();
    renderApp(<LeadsPage />, { route: "/leads", user: VENDEDOR });
    await screen.findByText("Nenhum lead ainda");
    expect(screen.queryByRole("button", { name: "Configurar integração" })).toBeNull();
  });

  it("erro ao carregar: mensagem e 'Tentar de novo'", async () => {
    vi.mocked(leadsService.list).mockRejectedValueOnce(new ApiError(500, "x"));
    renderApp(<LeadsPage />, { route: "/leads" });
    expect(await screen.findByText("Não foi possível carregar os leads")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findByText("Maria Souza")).toBeTruthy();
  });
});

describe("V2: cadastro essencial, telefone e lista", () => {
  const openForm = async () => {
    renderApp(<LeadsPage />, { route: "/leads?novo=1" });
    return screen.findByRole("dialog", { name: "Novo lead" });
  };

  it("telefone é obrigatório no cadastro e os opcionais ficam sob 'Mais informações'", async () => {
    const d = await openForm();
    const more = within(d).getByRole("button", { name: /Mais informações/ });
    expect(more.getAttribute("aria-expanded")).toBe("false");
    fireEvent.change(within(d).getByLabelText(/Nome/), { target: { value: "João" } });
    fireEvent.click(within(d).getByRole("button", { name: "Criar lead" }));
    expect(within(d).getByText("Informe o telefone.")).toBeTruthy();
    expect(leadsService.create).not.toHaveBeenCalled();
    fireEvent.click(more);
    expect(within(d).getByLabelText("E-mail")).toBeTruthy();
  });

  it("avisa que o telefone já existe, com link, sem bloquear; falha da consulta é silenciosa", async () => {
    vi.mocked(leadsService.findDuplicatePhone).mockResolvedValue({ leadId: "l1", name: "Maria Souza" });
    const d = await openForm();
    fireEvent.change(within(d).getByLabelText(/Telefone/), { target: { value: "11987654321" } });
    const link = await within(d).findByRole("link", { name: "Maria Souza" }, { timeout: 3000 });
    expect(link.getAttribute("href")).toBe("/leads/l1");
    expect((within(d).getByRole("button", { name: "Criar lead" }) as HTMLButtonElement).disabled).toBe(false);

    vi.mocked(leadsService.findDuplicatePhone).mockRejectedValue(new ApiError(404, "x"));
    fireEvent.change(within(d).getByLabelText(/Telefone/), { target: { value: "11911112222" } });
    await waitFor(() => expect(leadsService.findDuplicatePhone).toHaveBeenCalledWith("11911112222"), { timeout: 3000 });
    expect(within(d).queryByText(/já está no lead/)).toBeNull();
    expect(screen.queryByText(/Erro inesperado|Não foi possível/)).toBeNull();
  });

  it("a lista mostra o próximo passo com 'Atrasado' em texto; 'Mais filtros' conta os ativos", async () => {
    vi.mocked(leadsService.list).mockResolvedValue(
      page([makeLead({ nextCadenceStep: { day: 1, channel: "whatsapp", dueDate: "2020-01-01", objective: null } })]),
    );
    renderApp(<LeadsPage />, { route: "/leads" });
    expect(await screen.findByText(/Atrasado: WhatsApp · 01\/01\/2020/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Mais filtros" }));
    fireEvent.change(screen.getByRole("combobox", { name: "Origem" }), { target: { value: "google" } });
    expect(screen.getByRole("button", { name: "Mais filtros (1)" })).toBeTruthy();
    await waitFor(() => expect(vi.mocked(leadsService.list).mock.calls.at(-1)![0]).toMatchObject({ origin: "google" }));
  });
});
