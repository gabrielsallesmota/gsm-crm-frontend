/**
 * Plataforma de automações n8n (ADR 0015 do backend). Os tipos seguem o formato da API
 * (snake_case) de propósito: são lidos e devolvidos quase sem transformação, e manter os nomes
 * iguais aos do contrato evita uma camada de conversão a mais para cada campo.
 */

export type InstanceStatus = "draft" | "active" | "paused" | "suspended_quota" | "disabled";
export type DefinitionStatus = "draft" | "active" | "deprecated";
export type BindingStatus = "active" | "paused" | "retired";
export type BindingEnvironment = "qa" | "production";
export type RunStatus =
  | "pending"
  | "dispatching"
  | "accepted"
  | "succeeded"
  | "failed"
  | "timed_out"
  | "cancelled";
export type UsageMetric =
  | "conversations"
  | "sessions"
  | "messages"
  | "executions"
  | "model_calls"
  | "tokens"
  | "cost_cents";
export type UsagePeriod = "day" | "month" | "cycle";
export type OnExceed = "block" | "fallback" | "allow_and_flag";
export type WorkflowMode = "dedicated" | "shared";
export type ServiceKind =
  | "chatbot"
  | "lead_notification"
  | "report_daily"
  | "report_weekly"
  | "report_monthly"
  | "custom";

export interface SchemaProperty {
  type: "string" | "integer" | "number" | "boolean" | "array";
  title?: string;
  description?: string;
  enum?: string[];
  minimum?: number;
  maximum?: number;
  maxLength?: number;
  items?: { type: "string"; enum?: string[] };
}

export interface EditableSchema {
  type: "object";
  properties: Record<string, SchemaProperty>;
  required?: string[];
}

/** O que o CLIENTE vê de um serviço contratado: só leitura (quem configura é a GSM). */
export interface TenantInstance {
  id: string;
  display_name: string;
  status: InstanceStatus;
  description: string | null;
  category: string;
  service_kind: ServiceKind;
  updated_at: string;
}

export interface RunSummary {
  id: string;
  trigger: string;
  status: RunStatus;
  event_type: string | null;
  correlation_id: string;
  attempts: number;
  started_at: string | null;
  finished_at: string | null;
  duration_ms: number | null;
  error_code: string | null;
  error_message: string | null;
  created_at: string;
}

export interface UsageLine {
  metric: UsageMetric;
  period: UsagePeriod;
  period_start: string;
  limit: number | null;
  on_exceed: OnExceed | null;
  reserved: number;
  used: number;
  remaining: number | null;
}

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
}

// ---- plataforma ---------------------------------------------------------------------------------

export interface Definition {
  id: string;
  key: string;
  version: number;
  name: string;
  description: string | null;
  category: string;
  status: DefinitionStatus;
  trigger_kinds: string[];
  allowed_events: string[];
  action_scopes: string[];
  config_schema: EditableSchema;
  usage_policy: Record<string, unknown>;
  workflow_mode: WorkflowMode;
  service_kind: ServiceKind;
  has_template: boolean;
  row_version: number;
  created_at: string;
  updated_at: string;
  activated_at: string | null;
}

export interface DefinitionInput {
  name: string;
  description?: string | null;
  category?: string;
  trigger_kinds: string[];
  allowed_events: string[];
  action_scopes: string[];
  config_schema: EditableSchema;
  workflow_mode: WorkflowMode;
  service_kind: ServiceKind;
  /** JSON exportado do n8n (só chatbot dedicado). `undefined` = não mexe no modelo. */
  n8n_template?: Record<string, unknown> | null;
}

export interface Binding {
  id: string;
  definition_id: string;
  environment: BindingEnvironment;
  dedicated_tenant_id: string | null;
  shared: boolean;
  label: string | null;
  n8n_workflow_id: string | null;
  webhook_url: string;
  secret_hint: string;
  contract_version: number;
  workflow_version: string | null;
  checksum: string | null;
  status: BindingStatus;
  row_version: number;
  last_test_at: string | null;
  last_test_ok: boolean | null;
  last_test_detail: string | null;
  created_at: string;
  updated_at: string;
  retired_at: string | null;
}

export interface BindingWithSecret extends Binding {
  secret: string;
}

export interface Quota {
  metric: UsageMetric;
  period: UsagePeriod;
  limit: number;
  on_exceed: OnExceed;
}

export interface SecretRef {
  purpose: string;
  hint: string;
  created_at: string;
  rotated_at: string | null;
}

export interface PlatformInstance {
  id: string;
  tenant_id: string;
  display_name: string;
  status: InstanceStatus;
  definition: Definition;
  config: Record<string, unknown>;
  public_key: string | null;
  allowed_origins: string[];
  row_version: number;
  created_at: string;
  updated_at: string;
  quotas: Quota[];
  secrets: SecretRef[];
}

export interface PlatformRun extends RunSummary {
  binding_id: string | null;
  n8n_execution_id: string | null;
  actions: { id: string; type: string; outcome: string; code?: string }[];
  usage: Record<string, number> | null;
  attempts_detail: {
    attempt: number;
    outcome: string;
    status_code: number | null;
    duration_ms: number | null;
    error_code: string | null;
  }[];
}

// ---- contratos, serviços e franquia (fase D/E) ---------------------------------------------------

export type ContractStatus = "draft" | "active" | "suspended" | "ended";
export type ServiceLinkStatus = "active" | "suspended" | "ended";
export type BillingPeriod = "monthly" | "quarterly" | "semiannual" | "yearly" | "one_time";
export type FranchiseEffect = "immediate" | "next_cycle";

export interface ContractServiceLink {
  id: string;
  contract_id: string;
  tenant_automation_id: string;
  service_starts_on: string;
  status: ServiceLinkStatus;
  row_version: number;
}

export interface ServiceContract {
  id: string;
  reference: string;
  starts_on: string;
  ends_on: string | null;
  status: ContractStatus;
  in_force: boolean;
  renewal_terms: string | null;
  amount_cents: number | null;
  billing_period: BillingPeriod | null;
  notes: string | null;
  row_version: number;
  created_at: string;
  updated_at: string;
  services: ContractServiceLink[];
}

export interface ContractInput {
  reference: string;
  starts_on: string;
  ends_on: string | null;
  renewal_terms: string | null;
  amount_cents: number | null;
  billing_period: BillingPeriod | null;
  notes: string | null;
}

/** O que o cliente vê do contrato: vigência e situação, sem valor nem observações. */
export interface TenantContract {
  reference: string;
  starts_on: string;
  ends_on: string | null;
  status: ContractStatus;
  in_force: boolean;
  service_starts_on: string;
  service_status: ServiceLinkStatus;
}

export interface UsageCycle {
  cycle_start: string;
  cycle_end: string;
  next_renewal: string;
  base_limit: number;
  extra_limit: number;
  limit: number;
  used: number;
  reserved: number;
  balance: number;
  percent_used: number;
}

export interface HistoryItem {
  at: string;
  action: string;
  actor_user_id: string | null;
  resource_type: string | null;
  resource_id: string | null;
  metadata: Record<string, unknown>;
}

export interface ConversationItem {
  id: string;
  contact: string | null;
  lead_id: string | null;
  handling: "bot" | "human" | "closed";
  handoff_requested_at: string | null;
  started_at: string;
  last_message_at: string | null;
  last_preview: string | null;
  message_count: number;
}

export interface ConversationLine {
  id: string;
  author: "visitor" | "bot" | "agent";
  text: string;
  at: string;
}

export interface ConversationFilters {
  since?: string | undefined;
  until?: string | undefined;
  q?: string | undefined;
  handling?: ConversationItem["handling"] | undefined;
}

// ---- agentes de IA (fase F) ---------------------------------------------------------------------

export type AgentVersionStatus = "draft" | "published" | "archived";
export type Formality = "informal" | "neutral" | "formal";

export interface AgentDraft {
  system_prompt: string;
  personality: string | null;
  tone: string | null;
  formality: Formality | null;
  language: string;
  business_rules: string | null;
  qualification_questions: string[];
  handoff_criteria: string | null;
  provider: string;
  model: string;
  params: Record<string, number>;
  tools: string[];
  note: string | null;
}

export interface AgentVersion extends AgentDraft {
  id: string;
  version: number;
  status: AgentVersionStatus;
  created_at: string;
  updated_at: string;
  published_at: string | null;
}

export interface Agent {
  id: string;
  tenant_automation_id: string;
  name: string;
  objective: string | null;
  published_version_id: string | null;
  row_version: number;
  created_at: string;
  updated_at: string;
  versions: AgentVersion[];
}

export interface KnowledgeDocument {
  id: string;
  kind: "text" | "faq";
  title: string;
  question: string | null;
  content: string;
  status: "active" | "archived";
  version: number;
  updated_at: string;
}

export interface KnowledgeHit {
  title: string;
  kind: string;
  content: string;
  rank: number;
}

// ---- cofre de dados sensíveis -------------------------------------------------------------------

export interface SensitiveRecord {
  id: string;
  kind: "cpf";
  masked: string;
  purpose: string;
  channel: "webchat" | "crm";
  consent_text_version: string | null;
  consent_at: string | null;
  retention_until: string;
  created_at: string;
  anonymized_at: string | null;
}

export const INSTANCE_STATUS_LABELS: Record<InstanceStatus, string> = {
  draft: "Em configuração",
  active: "Ativa",
  paused: "Pausada",
  suspended_quota: "Franquia esgotada",
  disabled: "Desligada pela GSM",
};

export const RUN_STATUS_LABELS: Record<RunStatus, string> = {
  pending: "Na fila",
  dispatching: "Enviando",
  accepted: "Em execução",
  succeeded: "Concluída",
  failed: "Falhou",
  timed_out: "Sem resposta",
  cancelled: "Cancelada",
};

export const METRIC_LABELS: Record<UsageMetric, string> = {
  conversations: "Conversas",
  sessions: "Sessões",
  messages: "Mensagens",
  executions: "Execuções",
  model_calls: "Chamadas de IA",
  tokens: "Tokens de IA",
  cost_cents: "Custo estimado (centavos)",
};

export const PERIOD_LABELS: Record<UsagePeriod, string> = {
  day: "por dia",
  month: "no mês",
  cycle: "no ciclo de 30 dias",
};

export const SERVICE_KIND_LABELS: Record<ServiceKind, string> = {
  chatbot: "Chatbot",
  lead_notification: "Aviso de lead novo",
  report_daily: "Relatório diário",
  report_weekly: "Relatório semanal",
  report_monthly: "Relatório mensal",
  custom: "Personalizada",
};

export const WORKFLOW_MODE_LABELS: Record<WorkflowMode, string> = {
  dedicated: "Dedicado (um por organização)",
  shared: "Compartilhado (um para todas)",
};

export const CONTRACT_STATUS_LABELS: Record<ContractStatus, string> = {
  draft: "Rascunho",
  active: "Ativo",
  suspended: "Suspenso",
  ended: "Encerrado",
};

export const SERVICE_STATUS_LABELS: Record<ServiceLinkStatus, string> = {
  active: "Ativo",
  suspended: "Suspenso",
  ended: "Encerrado",
};

export const BILLING_PERIOD_LABELS: Record<BillingPeriod, string> = {
  monthly: "Mensal",
  quarterly: "Trimestral",
  semiannual: "Semestral",
  yearly: "Anual",
  one_time: "Pagamento único",
};

export const HANDLING_LABELS: Record<ConversationItem["handling"], string> = {
  bot: "Com a IA",
  human: "Com a equipe",
  closed: "Encerrada",
};

export const AGENT_STATUS_LABELS: Record<AgentVersionStatus, string> = {
  draft: "Rascunho",
  published: "Publicada",
  archived: "Arquivada",
};
