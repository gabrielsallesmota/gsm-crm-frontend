import { apiRequest } from "../repositories/api/ApiClient";
import { NotImplementedError } from "../utils/errors";
import { selectRepository } from "./factory";
import { toAutomationRule, toAutomationRules } from "../utils/automations";
import type { AutomationKey, AutomationRule, UpdateAutomationInput } from "../types/automations";

/**
 * Automações comerciais (CRM-003C) — consome `/api/v1/automations`. Nenhuma chamada daqui
 * envia mensagem: as regras criam tarefas internas ou avisam a equipe. O cliente só LÊ; quem
 * liga/desliga e ajusta prazos é a GSM, pela Plataforma (`/platform/tenants/{id}/automation-rules`).
 */
const BASE = "/api/v1/automations";
const platformBase = (tenantId: string) => `/api/v1/platform/tenants/${tenantId}/automation-rules`;

export interface AutomationsApi {
  list(): Promise<AutomationRule[]>;
  listForTenant(tenantId: string): Promise<AutomationRule[]>;
  updateForTenant(
    tenantId: string,
    key: AutomationKey,
    input: UpdateAutomationInput,
  ): Promise<AutomationRule>;
}

class AutomationsApiClient implements AutomationsApi {
  async list(): Promise<AutomationRule[]> {
    return toAutomationRules(await apiRequest<Record<string, unknown>>(BASE));
  }

  async listForTenant(tenantId: string): Promise<AutomationRule[]> {
    return toAutomationRules(await apiRequest<Record<string, unknown>>(platformBase(tenantId)));
  }

  async updateForTenant(
    tenantId: string,
    key: AutomationKey,
    input: UpdateAutomationInput,
  ): Promise<AutomationRule> {
    const body: Record<string, unknown> = { version: input.version };
    if (input.enabled !== undefined) body.enabled = input.enabled;
    if (input.params) body.params = input.params;
    const saved = toAutomationRule(
      await apiRequest<Record<string, unknown>>(`${platformBase(tenantId)}/${key}`, {
        method: "PUT",
        body: JSON.stringify(body),
      }),
    );
    if (!saved) throw new Error("Resposta inesperada do servidor.");
    return saved;
  }
}

function unavailable(): never {
  throw new NotImplementedError(
    "Automações comerciais",
    "As automações usam a API real e não funcionam na demonstração.",
  );
}

const demo: AutomationsApi = {
  list: async () => unavailable(),
  listForTenant: async () => unavailable(),
  updateForTenant: async () => unavailable(),
};

export const automationsService: AutomationsApi = selectRepository(
  () => demo,
  () => new AutomationsApiClient(),
);
