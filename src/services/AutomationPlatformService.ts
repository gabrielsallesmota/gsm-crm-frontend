import { apiRequest } from "../repositories/api/ApiClient";
import { NotImplementedError } from "../utils/errors";
import { selectRepository } from "./factory";
import type {
  Agent,
  AgentDraft,
  AgentVersion,
  Binding,
  BindingEnvironment,
  BindingStatus,
  BindingWithSecret,
  ContractInput,
  ContractServiceLink,
  ContractStatus,
  ConversationFilters,
  ConversationItem,
  ConversationLine,
  Definition,
  DefinitionInput,
  DefinitionStatus,
  FranchiseEffect,
  HistoryItem,
  InstanceStatus,
  KnowledgeDocument,
  KnowledgeHit,
  OnExceed,
  Page,
  PlatformInstance,
  PlatformRun,
  Quota,
  RunSummary,
  SecretRef,
  SensitiveRecord,
  ServiceContract,
  ServiceLinkStatus,
  TenantContract,
  TenantInstance,
  UsageCycle,
  UsageLine,
} from "../types/automationPlatform";

/**
 * Plataforma de automações n8n (ADR 0015 do backend):
 * - cliente: `/api/v1/automation-instances` — SÓ LEITURA (serviços contratados, contrato,
 *   ciclos, execuções e conversas). Quem configura é a GSM;
 * - Plataforma GSM: `/api/v1/platform/automations` (catálogo, workflows, instâncias, contratos,
 *   franquias e agentes de IA);
 * - cofre de dados sensíveis: `/api/v1/leads/{id}/sensitive-records` e `/sensitive-records`.
 * Autorização é do backend (papel, feature `automations`, platform staff).
 */
const TENANT = "/api/v1/automation-instances";
const PLATFORM = "/api/v1/platform/automations";

function json(method: string, body?: unknown): RequestInit {
  return body === undefined ? { method } : { method, body: JSON.stringify(body) };
}

export interface StatusChange<S> {
  status: S;
  row_version: number;
  reason: string;
}

export interface AutomationPlatformApi {
  // cliente (somente leitura)
  listInstances(): Promise<TenantInstance[]>;
  listRuns(id: string, page?: number): Promise<Page<RunSummary>>;
  usage(id: string): Promise<UsageLine[]>;
  contract(id: string): Promise<TenantContract | null>;
  cycles(id: string): Promise<UsageCycle[]>;
  conversations(
    id: string,
    filters: ConversationFilters,
    page?: number,
  ): Promise<Page<ConversationItem>>;
  conversationMessages(id: string, conversationId: string): Promise<ConversationLine[]>;
  // plataforma — catálogo e workflows
  listDefinitions(): Promise<Definition[]>;
  createDefinition(key: string, input: DefinitionInput): Promise<Definition>;
  updateDefinition(
    id: string,
    input: DefinitionInput & { status: DefinitionStatus; row_version: number },
  ): Promise<Definition>;
  listBindings(): Promise<Binding[]>;
  createBinding(input: {
    definition_id: string;
    environment: BindingEnvironment;
    dedicated_tenant_id?: string | null;
    webhook_url: string;
    label?: string | null;
    n8n_workflow_id?: string | null;
    workflow_version?: string | null;
  }): Promise<BindingWithSecret>;
  updateBinding(
    id: string,
    input: {
      webhook_url: string;
      label?: string | null;
      n8n_workflow_id?: string | null;
      workflow_version?: string | null;
      status: BindingStatus;
      row_version: number;
    },
  ): Promise<Binding>;
  rotateBindingSecret(id: string): Promise<BindingWithSecret>;
  testBinding(id: string): Promise<Binding>;
  // plataforma — instâncias por organização
  listTenantInstances(tenantId: string): Promise<PlatformInstance[]>;
  createTenantInstance(
    tenantId: string,
    input: {
      definition_id: string;
      display_name?: string | null;
      config: Record<string, unknown>;
      allowed_origins: string[];
    },
  ): Promise<PlatformInstance>;
  updateTenantInstance(
    tenantId: string,
    id: string,
    input: {
      row_version: number;
      display_name?: string | null;
      status?: InstanceStatus;
      config?: Record<string, unknown>;
      allowed_origins?: string[];
    },
  ): Promise<PlatformInstance>;
  replaceQuotas(tenantId: string, id: string, items: Quota[]): Promise<Quota[]>;
  putSecret(tenantId: string, id: string, purpose: string, value: string): Promise<SecretRef>;
  deleteSecret(tenantId: string, id: string, purpose: string): Promise<void>;
  listPlatformRuns(tenantId: string, id: string): Promise<PlatformRun[]>;
  triggerInstance(
    tenantId: string,
    id: string,
    idempotencyKey: string,
    input?: Record<string, unknown>,
  ): Promise<{ run_id: string; replayed: boolean }>;
  provisionWorkflow(
    tenantId: string,
    id: string,
    environment: BindingEnvironment,
  ): Promise<{ binding: Binding; secret: string | null; reused: boolean }>;
  // plataforma — contratos, serviços e franquia
  listContracts(tenantId: string): Promise<ServiceContract[]>;
  createContract(tenantId: string, input: ContractInput): Promise<ServiceContract>;
  updateContract(
    tenantId: string,
    id: string,
    input: ContractInput & { row_version: number },
  ): Promise<ServiceContract>;
  changeContractStatus(
    tenantId: string,
    id: string,
    input: StatusChange<ContractStatus>,
  ): Promise<ServiceContract>;
  renewContract(
    tenantId: string,
    id: string,
    input: { ends_on: string; row_version: number; reason: string },
  ): Promise<ServiceContract>;
  linkService(
    tenantId: string,
    contractId: string,
    input: { tenant_automation_id: string; service_starts_on: string },
  ): Promise<ContractServiceLink>;
  changeServiceStatus(
    tenantId: string,
    serviceId: string,
    input: StatusChange<ServiceLinkStatus>,
  ): Promise<ContractServiceLink>;
  changeFranchise(
    tenantId: string,
    instanceId: string,
    input: { base_limit: number; effect: FranchiseEffect; on_exceed: OnExceed; reason: string },
  ): Promise<UsageCycle | null>;
  grantExtra(
    tenantId: string,
    instanceId: string,
    input: { quantity: number; reason: string },
  ): Promise<UsageCycle>;
  platformCycles(tenantId: string, instanceId: string): Promise<UsageCycle[]>;
  contractHistory(tenantId: string): Promise<HistoryItem[]>;
  // plataforma — agentes de IA
  listAgents(tenantId: string): Promise<Agent[]>;
  createAgent(
    tenantId: string,
    input: { tenant_automation_id: string; name: string; objective?: string | null },
  ): Promise<Agent>;
  getAgent(tenantId: string, agentId: string): Promise<Agent>;
  saveDraft(tenantId: string, agentId: string, draft: AgentDraft): Promise<AgentVersion>;
  publishVersion(tenantId: string, agentId: string, versionId: string): Promise<AgentVersion>;
  restoreVersion(tenantId: string, agentId: string, versionId: string): Promise<AgentVersion>;
  previewPrompt(tenantId: string, agentId: string, versionId: string): Promise<string>;
  listDocuments(tenantId: string, agentId: string): Promise<KnowledgeDocument[]>;
  saveDocument(
    tenantId: string,
    agentId: string,
    input: { kind: "text" | "faq"; title: string; question?: string | null; content: string },
    documentId?: string,
  ): Promise<KnowledgeDocument>;
  archiveDocument(tenantId: string, agentId: string, documentId: string): Promise<void>;
  searchKnowledge(tenantId: string, agentId: string, query: string): Promise<KnowledgeHit[]>;
  // cofre
  listSensitive(leadId: string): Promise<SensitiveRecord[]>;
  revealSensitive(recordId: string): Promise<SensitiveRecord & { value: string }>;
  anonymizeSensitive(recordId: string): Promise<SensitiveRecord>;
}

class AutomationPlatformApiClient implements AutomationPlatformApi {
  async listInstances() {
    return (await apiRequest<{ items: TenantInstance[] }>(TENANT)).items;
  }
  listRuns(id: string, page = 1) {
    return apiRequest<Page<RunSummary>>(`${TENANT}/${id}/executions?page=${page}&page_size=10`);
  }
  async usage(id: string) {
    return (await apiRequest<{ items: UsageLine[] }>(`${TENANT}/${id}/usage`)).items;
  }
  contract(id: string) {
    return apiRequest<TenantContract | null>(`${TENANT}/${id}/contract`);
  }
  cycles(id: string) {
    return apiRequest<UsageCycle[]>(`${TENANT}/${id}/cycles`);
  }
  conversations(id: string, filters: ConversationFilters, page = 1) {
    const params = new URLSearchParams({ page: String(page), page_size: "20" });
    for (const [key, value] of Object.entries(filters)) if (value) params.set(key, value);
    return apiRequest<Page<ConversationItem>>(`${TENANT}/${id}/conversations?${params}`);
  }
  conversationMessages(id: string, conversationId: string) {
    return apiRequest<ConversationLine[]>(
      `${TENANT}/${id}/conversations/${conversationId}/messages`,
    );
  }
  listDefinitions() {
    return apiRequest<Definition[]>(`${PLATFORM}/definitions`);
  }
  createDefinition(key: string, input: DefinitionInput) {
    return apiRequest<Definition>(`${PLATFORM}/definitions`, json("POST", { key, ...input }));
  }
  updateDefinition(
    id: string,
    input: DefinitionInput & { status: DefinitionStatus; row_version: number },
  ) {
    return apiRequest<Definition>(`${PLATFORM}/definitions/${id}`, json("PUT", input));
  }
  listBindings() {
    return apiRequest<Binding[]>(`${PLATFORM}/bindings`);
  }
  createBinding(input: Parameters<AutomationPlatformApi["createBinding"]>[0]) {
    return apiRequest<BindingWithSecret>(`${PLATFORM}/bindings`, json("POST", input));
  }
  updateBinding(id: string, input: Parameters<AutomationPlatformApi["updateBinding"]>[1]) {
    return apiRequest<Binding>(`${PLATFORM}/bindings/${id}`, json("PUT", input));
  }
  rotateBindingSecret(id: string) {
    return apiRequest<BindingWithSecret>(`${PLATFORM}/bindings/${id}/rotate-secret`, json("POST"));
  }
  testBinding(id: string) {
    return apiRequest<Binding>(`${PLATFORM}/bindings/${id}/test`, json("POST"));
  }
  async listTenantInstances(tenantId: string) {
    return (
      await apiRequest<{ items: PlatformInstance[] }>(`${PLATFORM}/tenants/${tenantId}/instances`)
    ).items;
  }
  createTenantInstance(
    tenantId: string,
    input: Parameters<AutomationPlatformApi["createTenantInstance"]>[1],
  ) {
    return apiRequest<PlatformInstance>(
      `${PLATFORM}/tenants/${tenantId}/instances`,
      json("POST", input),
    );
  }
  updateTenantInstance(
    tenantId: string,
    id: string,
    input: Parameters<AutomationPlatformApi["updateTenantInstance"]>[2],
  ) {
    return apiRequest<PlatformInstance>(
      `${PLATFORM}/tenants/${tenantId}/instances/${id}`,
      json("PATCH", input),
    );
  }
  replaceQuotas(tenantId: string, id: string, items: Quota[]) {
    return apiRequest<Quota[]>(
      `${PLATFORM}/tenants/${tenantId}/instances/${id}/quotas`,
      json("PUT", { items }),
    );
  }
  putSecret(tenantId: string, id: string, purpose: string, value: string) {
    return apiRequest<SecretRef>(
      `${PLATFORM}/tenants/${tenantId}/instances/${id}/secrets/${encodeURIComponent(purpose)}`,
      json("PUT", { value }),
    );
  }
  async deleteSecret(tenantId: string, id: string, purpose: string) {
    await apiRequest<unknown>(
      `${PLATFORM}/tenants/${tenantId}/instances/${id}/secrets/${encodeURIComponent(purpose)}`,
      { method: "DELETE" },
    );
  }
  listPlatformRuns(tenantId: string, id: string) {
    return apiRequest<PlatformRun[]>(`${PLATFORM}/tenants/${tenantId}/instances/${id}/runs`);
  }
  triggerInstance(
    tenantId: string,
    id: string,
    idempotencyKey: string,
    input: Record<string, unknown> = {},
  ) {
    return apiRequest<{ run_id: string; replayed: boolean }>(
      `${PLATFORM}/tenants/${tenantId}/instances/${id}/trigger`,
      {
        method: "POST",
        body: JSON.stringify({ input }),
        headers: { "Idempotency-Key": idempotencyKey },
      },
    );
  }
  provisionWorkflow(tenantId: string, id: string, environment: BindingEnvironment) {
    return apiRequest<{ binding: Binding; secret: string | null; reused: boolean }>(
      `${PLATFORM}/tenants/${tenantId}/instances/${id}/provision`,
      json("POST", { environment }),
    );
  }
  listContracts(tenantId: string) {
    return apiRequest<ServiceContract[]>(`${PLATFORM}/tenants/${tenantId}/contracts`);
  }
  createContract(tenantId: string, input: ContractInput) {
    return apiRequest<ServiceContract>(
      `${PLATFORM}/tenants/${tenantId}/contracts`,
      json("POST", input),
    );
  }
  updateContract(tenantId: string, id: string, input: ContractInput & { row_version: number }) {
    return apiRequest<ServiceContract>(
      `${PLATFORM}/tenants/${tenantId}/contracts/${id}`,
      json("PUT", input),
    );
  }
  changeContractStatus(tenantId: string, id: string, input: StatusChange<ContractStatus>) {
    return apiRequest<ServiceContract>(
      `${PLATFORM}/tenants/${tenantId}/contracts/${id}/status`,
      json("POST", input),
    );
  }
  renewContract(
    tenantId: string,
    id: string,
    input: { ends_on: string; row_version: number; reason: string },
  ) {
    return apiRequest<ServiceContract>(
      `${PLATFORM}/tenants/${tenantId}/contracts/${id}/renew`,
      json("POST", input),
    );
  }
  linkService(
    tenantId: string,
    contractId: string,
    input: { tenant_automation_id: string; service_starts_on: string },
  ) {
    return apiRequest<ContractServiceLink>(
      `${PLATFORM}/tenants/${tenantId}/contracts/${contractId}/services`,
      json("POST", input),
    );
  }
  changeServiceStatus(tenantId: string, serviceId: string, input: StatusChange<ServiceLinkStatus>) {
    return apiRequest<ContractServiceLink>(
      `${PLATFORM}/tenants/${tenantId}/contract-services/${serviceId}/status`,
      json("POST", input),
    );
  }
  changeFranchise(
    tenantId: string,
    instanceId: string,
    input: { base_limit: number; effect: FranchiseEffect; on_exceed: OnExceed; reason: string },
  ) {
    return apiRequest<UsageCycle | null>(
      `${PLATFORM}/tenants/${tenantId}/instances/${instanceId}/franchise`,
      json("PUT", { metric: "conversations", ...input }),
    );
  }
  grantExtra(tenantId: string, instanceId: string, input: { quantity: number; reason: string }) {
    return apiRequest<UsageCycle>(
      `${PLATFORM}/tenants/${tenantId}/instances/${instanceId}/franchise/extras`,
      json("POST", { metric: "conversations", ...input }),
    );
  }
  platformCycles(tenantId: string, instanceId: string) {
    return apiRequest<UsageCycle[]>(
      `${PLATFORM}/tenants/${tenantId}/instances/${instanceId}/cycles`,
    );
  }
  contractHistory(tenantId: string) {
    return apiRequest<HistoryItem[]>(`${PLATFORM}/tenants/${tenantId}/history`);
  }
  listAgents(tenantId: string) {
    return apiRequest<Agent[]>(`${PLATFORM}/tenants/${tenantId}/agents`);
  }
  createAgent(
    tenantId: string,
    input: { tenant_automation_id: string; name: string; objective?: string | null },
  ) {
    return apiRequest<Agent>(`${PLATFORM}/tenants/${tenantId}/agents`, json("POST", input));
  }
  getAgent(tenantId: string, agentId: string) {
    return apiRequest<Agent>(`${PLATFORM}/tenants/${tenantId}/agents/${agentId}`);
  }
  saveDraft(tenantId: string, agentId: string, draft: AgentDraft) {
    return apiRequest<AgentVersion>(
      `${PLATFORM}/tenants/${tenantId}/agents/${agentId}/draft`,
      json("PUT", draft),
    );
  }
  publishVersion(tenantId: string, agentId: string, versionId: string) {
    return apiRequest<AgentVersion>(
      `${PLATFORM}/tenants/${tenantId}/agents/${agentId}/versions/${versionId}/publish`,
      json("POST"),
    );
  }
  restoreVersion(tenantId: string, agentId: string, versionId: string) {
    return apiRequest<AgentVersion>(
      `${PLATFORM}/tenants/${tenantId}/agents/${agentId}/versions/${versionId}/restore`,
      json("POST"),
    );
  }
  async previewPrompt(tenantId: string, agentId: string, versionId: string) {
    return (
      await apiRequest<{ system_prompt: string }>(
        `${PLATFORM}/tenants/${tenantId}/agents/${agentId}/versions/${versionId}/prompt`,
      )
    ).system_prompt;
  }
  listDocuments(tenantId: string, agentId: string) {
    return apiRequest<KnowledgeDocument[]>(
      `${PLATFORM}/tenants/${tenantId}/agents/${agentId}/documents`,
    );
  }
  saveDocument(
    tenantId: string,
    agentId: string,
    input: { kind: "text" | "faq"; title: string; question?: string | null; content: string },
    documentId?: string,
  ) {
    const base = `${PLATFORM}/tenants/${tenantId}/agents/${agentId}/documents`;
    return documentId
      ? apiRequest<KnowledgeDocument>(`${base}/${documentId}`, json("PUT", input))
      : apiRequest<KnowledgeDocument>(base, json("POST", input));
  }
  async archiveDocument(tenantId: string, agentId: string, documentId: string) {
    await apiRequest<unknown>(
      `${PLATFORM}/tenants/${tenantId}/agents/${agentId}/documents/${documentId}`,
      { method: "DELETE" },
    );
  }
  searchKnowledge(tenantId: string, agentId: string, query: string) {
    return apiRequest<KnowledgeHit[]>(
      `${PLATFORM}/tenants/${tenantId}/agents/${agentId}/knowledge/search`,
      json("POST", { query }),
    );
  }
  listSensitive(leadId: string) {
    return apiRequest<SensitiveRecord[]>(`/api/v1/leads/${leadId}/sensitive-records`);
  }
  revealSensitive(recordId: string) {
    return apiRequest<SensitiveRecord & { value: string }>(
      `/api/v1/sensitive-records/${recordId}/reveal`,
      json("POST"),
    );
  }
  anonymizeSensitive(recordId: string) {
    return apiRequest<SensitiveRecord>(
      `/api/v1/sensitive-records/${recordId}/anonymize`,
      json("POST"),
    );
  }
}

function unavailable(): never {
  throw new NotImplementedError(
    "Automações personalizadas",
    "As automações usam a API real e não funcionam na demonstração.",
  );
}

const demo = new Proxy({} as AutomationPlatformApi, {
  get: () => async () => unavailable(),
});

export const automationPlatformService: AutomationPlatformApi = selectRepository(
  () => demo,
  () => new AutomationPlatformApiClient(),
);
