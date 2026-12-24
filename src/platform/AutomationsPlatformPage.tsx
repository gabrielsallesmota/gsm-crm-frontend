import { useMemo, useState } from "react";
import { useAsyncResource } from "../hooks/useAsyncResource";
import { useOrganization, useOrganizations } from "../hooks/usePlatform";
import { useToast } from "../hooks/useToast";
import { automationPlatformService } from "../services/AutomationPlatformService";
import { Button } from "../components/common/Button";
import { EmptyState } from "../components/common/EmptyState";
import { formatDateTime } from "../utils/datetime";
import {
  INSTANCE_STATUS_LABELS,
  METRIC_LABELS,
  RUN_STATUS_LABELS,
  SERVICE_KIND_LABELS,
  WORKFLOW_MODE_LABELS,
  type Binding,
  type BindingEnvironment,
  type BindingStatus,
  type Definition,
  type DefinitionInput,
  type DefinitionStatus,
  type EditableSchema,
  type InstanceStatus,
  type OnExceed,
  type PlatformInstance,
  type Quota,
  type ServiceKind,
  type UsageMetric,
  type UsagePeriod,
  type WorkflowMode,
} from "../types/automationPlatform";
import styles from "./Platform.module.css";

/**
 * Plataforma GSM → Automações (ADR 0015 do backend). Três frentes:
 * - Catálogo: definições versionadas (ativar congela schema, eventos e ações);
 * - Workflows: o webhook do n8n por ambiente, compartilhado ou dedicado a uma organização, com
 *   segredo HMAC mostrado UMA vez e teste assinado;
 * - Por organização: instâncias, configuração, franquias, credenciais (só escrita) e o histórico
 *   detalhado das execuções.
 */
type Tab = "catalog" | "workflows" | "tenants";

const TRIGGERS = [
  { value: "event", label: "Evento do CRM" },
  { value: "manual", label: "Manual" },
  { value: "chat", label: "Chat do site" },
  { value: "schedule", label: "Agendado" },
];
const EVENTS = [
  "lead.created",
  "lead.updated",
  "lead.stage_changed",
  "lead.won",
  "lead.lost",
  "chat.message_received",
  "automation.manual_trigger",
];
const SCOPES = [
  { value: "lead.upsert", label: "Criar/completar lead" },
  { value: "lead.activity", label: "Atividade na timeline" },
  { value: "chat.reply", label: "Responder no chat" },
  { value: "handoff.request", label: "Pedir atendimento humano" },
  { value: "notify.team", label: "Registrar aviso à equipe" },
  { value: "sensitive.request:cpf", label: "Pedir CPF (componente seguro)" },
];
const DEFINITION_STATUS: Record<DefinitionStatus, string> = {
  draft: "Rascunho",
  active: "Ativa",
  deprecated: "Obsoleta",
};
const BINDING_STATUS: Record<BindingStatus, string> = {
  active: "Ativo",
  paused: "Pausado",
  retired: "Aposentado",
};

export function AutomationsPlatformPage() {
  const [tab, setTab] = useState<Tab>("catalog");
  const definitions = useAsyncResource(() => automationPlatformService.listDefinitions(), []);
  const bindings = useAsyncResource(() => automationPlatformService.listBindings(), []);

  return (
    <div>
      <div className={styles.pageHeader}>
        <div>
          <h1 className={styles.title}>Automações</h1>
          <p className={styles.subtitle}>
            O CRM decide e guarda tudo; o n8n só executa. Nada aqui exige deploy.
          </p>
        </div>
        <div className={styles.toolbar} role="tablist" aria-label="Seção">
          {(
            [
              ["catalog", "Catálogo"],
              ["workflows", "Workflows n8n"],
              ["tenants", "Por organização"],
            ] as [Tab, string][]
          ).map(([value, label]) => (
            <Button
              key={value}
              role="tab"
              aria-selected={tab === value}
              variant={tab === value ? "primary" : "ghost"}
              onClick={() => setTab(value)}
            >
              {label}
            </Button>
          ))}
        </div>
      </div>
      {tab === "catalog" && (
        <CatalogTab
          definitions={definitions.data ?? []}
          loading={definitions.loading}
          error={definitions.error}
          onChanged={definitions.reload}
        />
      )}
      {tab === "workflows" && (
        <WorkflowsTab
          definitions={definitions.data ?? []}
          bindings={bindings.data ?? []}
          onChanged={bindings.reload}
        />
      )}
      {tab === "tenants" && (
        <TenantsTab definitions={definitions.data ?? []} bindings={bindings.data ?? []} />
      )}
    </div>
  );
}

// ================================================================================================
// Catálogo
// ================================================================================================

function CatalogTab({
  definitions,
  loading,
  error,
  onChanged,
}: {
  definitions: Definition[];
  loading: boolean;
  error: Error | null;
  onChanged: () => void;
}) {
  const [editing, setEditing] = useState<Definition | "new" | null>(null);
  if (error)
    return <EmptyState title="Não foi possível carregar o catálogo" message={error.message} />;
  return (
    <>
      <div className={styles.actions}>
        <Button onClick={() => setEditing("new")}>Nova definição</Button>
      </div>
      {editing && (
        <DefinitionForm
          current={editing === "new" ? null : editing}
          onDone={() => {
            setEditing(null);
            onChanged();
          }}
          onCancel={() => setEditing(null)}
        />
      )}
      {loading && definitions.length === 0 && <p className={styles.muted}>Carregando…</p>}
      <div className={styles.tableWrap}>
        <table className={`${styles.table} gsm-cards`}>
          <thead>
            <tr>
              <th>Definição</th>
              <th>Status</th>
              <th>Gatilhos</th>
              <th>Ações permitidas</th>
              <th aria-label="Editar" />
            </tr>
          </thead>
          <tbody>
            {definitions.map((d) => (
              <tr key={d.id}>
                <td data-primary>
                  <strong>{d.name}</strong>
                  <div className={styles.muted}>
                    {d.key} · v{d.version}
                  </div>
                </td>
                <td data-label="Status">
                  <span className={`${styles.pill} ${d.status === "active" ? styles.pillActive : styles.pillNeutral}`}>
                    {DEFINITION_STATUS[d.status]}
                  </span>
                </td>
                <td data-label="Gatilhos">{d.trigger_kinds.join(", ")}</td>
                <td data-label="Ações permitidas">{d.action_scopes.join(", ") || "—"}</td>
                <td data-actions>
                  <Button variant="ghost" onClick={() => setEditing(d)}>
                    Editar
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function toggle(list: string[], value: string): string[] {
  return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
}

function DefinitionForm({
  current,
  onDone,
  onCancel,
}: {
  current: Definition | null;
  onDone: () => void;
  onCancel: () => void;
}) {
  const { toast, toastError } = useToast();
  const frozen = current !== null && current.status !== "draft";
  const [key, setKey] = useState(current?.key ?? "");
  const [name, setName] = useState(current?.name ?? "");
  const [description, setDescription] = useState(current?.description ?? "");
  const [triggers, setTriggers] = useState<string[]>(current?.trigger_kinds ?? ["event"]);
  const [events, setEvents] = useState<string[]>(current?.allowed_events ?? []);
  const [scopes, setScopes] = useState<string[]>(current?.action_scopes ?? []);
  const [schema, setSchema] = useState(
    JSON.stringify(current?.config_schema ?? { type: "object", properties: {} }, null, 2),
  );
  const [serviceKind, setServiceKind] = useState<ServiceKind>(current?.service_kind ?? "custom");
  const [mode, setMode] = useState<WorkflowMode>(current?.workflow_mode ?? "shared");
  const [template, setTemplate] = useState("");
  const [status, setStatus] = useState<DefinitionStatus>(current?.status ?? "draft");
  const [busy, setBusy] = useState(false);

  async function submit() {
    let parsed: EditableSchema;
    try {
      parsed = JSON.parse(schema) as EditableSchema;
    } catch {
      toast("O schema não é um JSON válido.", "error");
      return;
    }
    let n8nTemplate: Record<string, unknown> | undefined;
    if (template.trim()) {
      try {
        n8nTemplate = JSON.parse(template) as Record<string, unknown>;
      } catch {
        toast("O modelo do n8n não é um JSON válido.", "error");
        return;
      }
    }
    const input: DefinitionInput = {
      name,
      description: description || null,
      trigger_kinds: triggers,
      allowed_events: events,
      action_scopes: scopes,
      config_schema: parsed,
      service_kind: serviceKind,
      // Chatbot é sempre dedicado; avisos e relatórios, sempre compartilhados (o backend confere).
      workflow_mode: serviceKind === "chatbot" ? "dedicated" : serviceKind === "custom" ? mode : "shared",
      ...(n8nTemplate ? { n8n_template: n8nTemplate } : {}),
    };
    setBusy(true);
    try {
      if (current) {
        await automationPlatformService.updateDefinition(current.id, {
          ...input,
          status,
          row_version: current.row_version,
        });
      } else {
        await automationPlatformService.createDefinition(key, input);
      }
      toast("Definição salva.");
      onDone();
    } catch (err) {
      toastError(err, "Não foi possível salvar a definição.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={styles.panel}>
      <h2 className={styles.panelTitle}>
        {current ? `${current.key} · v${current.version}` : "Nova definição"}
      </h2>
      {frozen && (
        <p className={styles.notice}>
          Versão já ativada: schema, gatilhos, eventos e ações estão congelados. Para mudar o
          comportamento, crie uma nova versão com a mesma chave.
        </p>
      )}
      <div className={styles.formGrid}>
        {!current && (
          <label>
            Chave (ex.: chatbot_site)
            <input className={styles.input} value={key} onChange={(e) => setKey(e.target.value)} />
          </label>
        )}
        <label>
          Nome
          <input className={styles.input} value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label>
          Descrição (o cliente vê)
          <input
            className={styles.input}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </label>
        <label>
          Tipo de serviço
          <select
            className={styles.select}
            value={serviceKind}
            disabled={frozen}
            onChange={(e) => setServiceKind(e.target.value as ServiceKind)}
          >
            {Object.entries(SERVICE_KIND_LABELS).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </label>
        <label>
          Workflow no n8n
          <select
            className={styles.select}
            value={serviceKind === "chatbot" ? "dedicated" : serviceKind === "custom" ? mode : "shared"}
            disabled={frozen || serviceKind !== "custom"}
            onChange={(e) => setMode(e.target.value as WorkflowMode)}
          >
            {Object.entries(WORKFLOW_MODE_LABELS).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </label>
        {current && (
          <label>
            Status
            <select
              className={styles.select}
              value={status}
              onChange={(e) => setStatus(e.target.value as DefinitionStatus)}
            >
              {Object.entries(DEFINITION_STATUS).map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <fieldset className={styles.checkGroup} disabled={frozen}>
        <legend>Gatilhos</legend>
        {TRIGGERS.map((t) => (
          <label key={t.value}>
            <input
              type="checkbox"
              checked={triggers.includes(t.value)}
              onChange={() => setTriggers(toggle(triggers, t.value))}
            />{" "}
            {t.label}
          </label>
        ))}
      </fieldset>
      <fieldset className={styles.checkGroup} disabled={frozen}>
        <legend>Eventos</legend>
        {EVENTS.map((ev) => (
          <label key={ev}>
            <input
              type="checkbox"
              checked={events.includes(ev)}
              onChange={() => setEvents(toggle(events, ev))}
            />{" "}
            {ev}
          </label>
        ))}
      </fieldset>
      <fieldset className={styles.checkGroup} disabled={frozen}>
        <legend>O que o workflow pode pedir ao CRM</legend>
        {SCOPES.map((sc) => (
          <label key={sc.value}>
            <input
              type="checkbox"
              checked={scopes.includes(sc.value)}
              onChange={() => setScopes(toggle(scopes, sc.value))}
            />{" "}
            {sc.label}
          </label>
        ))}
      </fieldset>
      <label className={styles.block}>
        Schema da configuração (JSON — nunca credenciais)
        <textarea
          className={`${styles.input} ${styles.codeArea}`}
          rows={10}
          value={schema}
          disabled={frozen}
          onChange={(e) => setSchema(e.target.value)}
        />
      </label>
      <label className={styles.block}>
        Modelo do workflow (JSON exportado do n8n — usado para criar o workflow dedicado de cada
        organização){current?.has_template ? " · já existe um modelo; cole outro só para trocar" : ""}
        <textarea
          className={`${styles.input} ${styles.codeArea}`}
          rows={6}
          value={template}
          placeholder='{"nodes": [...], "connections": {...}}'
          onChange={(e) => setTemplate(e.target.value)}
        />
      </label>
      <div className={styles.actions}>
        <Button onClick={() => void submit()} disabled={busy}>
          Salvar
        </Button>
        <Button variant="ghost" onClick={onCancel}>
          Cancelar
        </Button>
      </div>
    </section>
  );
}

// ================================================================================================
// Workflows
// ================================================================================================

function WorkflowsTab({
  definitions,
  bindings,
  onChanged,
}: {
  definitions: Definition[];
  bindings: Binding[];
  onChanged: () => void;
}) {
  const { toast, toastError } = useToast();
  const [secret, setSecret] = useState<{ id: string; value: string } | null>(null);
  const [form, setForm] = useState({
    definition_id: "",
    environment: "qa" as BindingEnvironment,
    dedicated_tenant_id: "",
    webhook_url: "",
    label: "",
    n8n_workflow_id: "",
    workflow_version: "",
  });
  const names = useMemo(
    () => new Map(definitions.map((d) => [d.id, `${d.name} (${d.key} v${d.version})`])),
    [definitions],
  );

  async function create() {
    try {
      const created = await automationPlatformService.createBinding({
        ...form,
        dedicated_tenant_id: form.dedicated_tenant_id.trim() || null,
        label: form.label || null,
        n8n_workflow_id: form.n8n_workflow_id || null,
        workflow_version: form.workflow_version || null,
      });
      setSecret({ id: created.id, value: created.secret });
      toast("Workflow cadastrado (pausado). Copie o segredo agora.");
      onChanged();
    } catch (err) {
      toastError(err, "Não foi possível cadastrar o workflow.");
    }
  }

  async function act(b: Binding, action: "status" | "test" | "rotate", status?: BindingStatus) {
    try {
      if (action === "test") {
        const r = await automationPlatformService.testBinding(b.id);
        toast(r.last_test_ok ? "Teste ok." : `Teste falhou: ${r.last_test_detail ?? ""}`, r.last_test_ok ? undefined : "error");
      } else if (action === "rotate") {
        const r = await automationPlatformService.rotateBindingSecret(b.id);
        setSecret({ id: r.id, value: r.secret });
      } else if (status) {
        await automationPlatformService.updateBinding(b.id, {
          webhook_url: b.webhook_url,
          label: b.label,
          n8n_workflow_id: b.n8n_workflow_id,
          workflow_version: b.workflow_version,
          status,
          row_version: b.row_version,
        });
      }
      onChanged();
    } catch (err) {
      toastError(err, "Não foi possível concluir a ação.");
    }
  }

  return (
    <>
      {secret && (
        <section className={`${styles.notice}`} role="alert">
          <strong>Segredo do workflow (mostrado só agora):</strong>
          <code className={styles.code}>{secret.value}</code>
          <p className={styles.muted}>
            Cole no nó de verificação da assinatura do workflow. Depois de fechar, só gerando outro.
          </p>
          <Button variant="ghost" onClick={() => setSecret(null)}>
            Já copiei
          </Button>
        </section>
      )}
      <section className={styles.panel}>
        <h2 className={styles.panelTitle}>Novo workflow</h2>
        <div className={styles.formGrid}>
          <label>
            Definição
            <select
              className={styles.select}
              value={form.definition_id}
              onChange={(e) => setForm({ ...form, definition_id: e.target.value })}
            >
              <option value="">Escolha…</option>
              {definitions
                .filter((d) => d.status !== "deprecated")
                .map((d) => (
                  <option key={d.id} value={d.id}>
                    {names.get(d.id)}
                  </option>
                ))}
            </select>
          </label>
          <label>
            Ambiente
            <select
              className={styles.select}
              value={form.environment}
              onChange={(e) =>
                setForm({ ...form, environment: e.target.value as BindingEnvironment })
              }
            >
              <option value="qa">QA (URL de teste do n8n)</option>
              <option value="production">Produção</option>
            </select>
          </label>
          <label>
            URL do webhook
            <input
              className={styles.input}
              value={form.webhook_url}
              placeholder="https://n8n…/webhook/…"
              onChange={(e) => setForm({ ...form, webhook_url: e.target.value })}
            />
          </label>
          <label>
            Dedicado à organização (id do tenant, opcional)
            <input
              className={styles.input}
              value={form.dedicated_tenant_id}
              onChange={(e) => setForm({ ...form, dedicated_tenant_id: e.target.value })}
            />
          </label>
          <label>
            Nome interno
            <input
              className={styles.input}
              value={form.label}
              onChange={(e) => setForm({ ...form, label: e.target.value })}
            />
          </label>
          <label>
            Versão do workflow
            <input
              className={styles.input}
              value={form.workflow_version}
              onChange={(e) => setForm({ ...form, workflow_version: e.target.value })}
            />
          </label>
        </div>
        <div className={styles.actions}>
          <Button onClick={() => void create()} disabled={!form.definition_id || !form.webhook_url}>
            Cadastrar
          </Button>
        </div>
      </section>
      <div className={styles.tableWrap}>
        <table className={`${styles.table} gsm-cards`}>
          <thead>
            <tr>
              <th>Workflow</th>
              <th>Ambiente</th>
              <th>Status</th>
              <th>Segredo</th>
              <th>Último teste</th>
              <th aria-label="Ações" />
            </tr>
          </thead>
          <tbody>
            {bindings.map((b) => (
              <tr key={b.id}>
                <td data-primary>
                  <strong>{b.label || names.get(b.definition_id) || b.definition_id}</strong>
                  <div className={styles.muted}>
                    {b.shared ? "Compartilhado" : `Dedicado · ${b.dedicated_tenant_id}`} ·{" "}
                    {b.webhook_url}
                  </div>
                </td>
                <td data-label="Ambiente">{b.environment === "production" ? "Produção" : "QA"}</td>
                <td data-label="Status">
                  <span className={`${styles.pill} ${b.status === "active" ? styles.pillActive : styles.pillNeutral}`}>
                    {BINDING_STATUS[b.status]}
                  </span>
                </td>
                <td data-label="Segredo">{b.secret_hint}</td>
                <td data-label="Último teste">
                  {b.last_test_at
                    ? `${b.last_test_ok ? "ok" : "falhou"} · ${formatDateTime(b.last_test_at)}`
                    : "—"}
                </td>
                <td data-actions>
                  {b.status !== "retired" && (
                    <div className={styles.actions}>
                      <Button variant="ghost" onClick={() => void act(b, "test")}>
                        Testar
                      </Button>
                      <Button
                        variant="ghost"
                        onClick={() =>
                          void act(b, "status", b.status === "active" ? "paused" : "active")
                        }
                      >
                        {b.status === "active" ? "Pausar" : "Ativar"}
                      </Button>
                      <Button variant="ghost" onClick={() => void act(b, "rotate")}>
                        Novo segredo
                      </Button>
                      <Button variant="ghost" onClick={() => void act(b, "status", "retired")}>
                        Aposentar
                      </Button>
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

// ================================================================================================
// Por organização
// ================================================================================================

function TenantsTab({ definitions, bindings }: { definitions: Definition[]; bindings: Binding[] }) {
  const [search, setSearch] = useState("");
  const orgs = useOrganizations({ search, pageSize: 50 });
  const [orgId, setOrgId] = useState<string | undefined>(undefined);
  const org = useOrganization(orgId);
  const [tenantId, setTenantId] = useState<string | undefined>(undefined);

  return (
    <>
      <section className={styles.panel}>
        <div className={styles.formGrid}>
          <label>
            Buscar organização
            <input
              className={styles.input}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
          <label>
            Organização
            <select
              className={styles.select}
              value={orgId ?? ""}
              onChange={(e) => {
                setOrgId(e.target.value || undefined);
                setTenantId(undefined);
              }}
            >
              <option value="">Escolha…</option>
              {(orgs.data?.items ?? []).map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
          </label>
          {org.data && (
            <label>
              Empresa (tenant)
              <select
                className={styles.select}
                value={tenantId ?? ""}
                onChange={(e) => setTenantId(e.target.value || undefined)}
              >
                <option value="">Escolha…</option>
                {org.data.tenants.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                    {t.features.automations ? "" : " (feature desligada)"}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
      </section>
      {tenantId && (
        <TenantInstances
          key={tenantId}
          tenantId={tenantId}
          definitions={definitions}
          bindings={bindings}
        />
      )}
    </>
  );
}

function TenantInstances({
  tenantId,
  definitions,
  bindings,
}: {
  tenantId: string;
  definitions: Definition[];
  bindings: Binding[];
}) {
  const { toast, toastError } = useToast();
  const instances = useAsyncResource(
    () => automationPlatformService.listTenantInstances(tenantId),
    [tenantId],
  );
  const [definitionId, setDefinitionId] = useState("");
  const [config, setConfig] = useState("{}");
  const [origins, setOrigins] = useState("");

  async function create() {
    try {
      await automationPlatformService.createTenantInstance(tenantId, {
        definition_id: definitionId,
        config: JSON.parse(config) as Record<string, unknown>,
        allowed_origins: origins
          .split("\n")
          .map((v) => v.trim())
          .filter(Boolean),
      });
      toast("Automação habilitada (em configuração).");
      instances.reload();
    } catch (err) {
      toastError(err, "Não foi possível habilitar a automação.");
    }
  }

  return (
    <>
      <section className={styles.panel}>
        <h2 className={styles.panelTitle}>Habilitar automação</h2>
        <div className={styles.formGrid}>
          <label>
            Definição ativa
            <select
              className={styles.select}
              value={definitionId}
              onChange={(e) => setDefinitionId(e.target.value)}
            >
              <option value="">Escolha…</option>
              {definitions
                .filter((d) => d.status === "active")
                .map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} ({d.key} v{d.version})
                  </option>
                ))}
            </select>
          </label>
          <label>
            Configuração (JSON)
            <textarea
              className={`${styles.input} ${styles.codeArea}`}
              rows={4}
              value={config}
              onChange={(e) => setConfig(e.target.value)}
            />
          </label>
          <label>
            Origens do chat (uma por linha)
            <textarea
              className={styles.input}
              rows={3}
              value={origins}
              placeholder="https://www.cliente.com.br"
              onChange={(e) => setOrigins(e.target.value)}
            />
          </label>
        </div>
        <div className={styles.actions}>
          <Button onClick={() => void create()} disabled={!definitionId}>
            Habilitar
          </Button>
        </div>
      </section>
      {instances.error && <p className={`${styles.notice} ${styles.danger}`}>{instances.error.message}</p>}
      {(instances.data ?? []).map((inst) => (
        <InstancePanel
          key={`${inst.id}:${inst.row_version}`}
          tenantId={tenantId}
          instance={inst}
          bindings={bindings.filter(
            (b) => b.dedicated_tenant_id === tenantId && b.definition_id === inst.definition.id,
          )}
          onChanged={instances.reload}
        />
      ))}
    </>
  );
}

const METRICS: UsageMetric[] = [
  "conversations",
  "executions",
  "messages",
  "model_calls",
  "tokens",
  "cost_cents",
  "sessions",
];

function InstancePanel({
  tenantId,
  instance,
  bindings,
  onChanged,
}: {
  tenantId: string;
  instance: PlatformInstance;
  bindings: Binding[];
  onChanged: () => void;
}) {
  const { toast, toastError } = useToast();
  const [status, setStatus] = useState<InstanceStatus>(instance.status);
  const [config, setConfig] = useState(JSON.stringify(instance.config, null, 2));
  const [origins, setOrigins] = useState(instance.allowed_origins.join("\n"));
  const [provisioned, setProvisioned] = useState<string | null>(null);
  const [quotas, setQuotas] = useState<Quota[]>(instance.quotas);
  const [secretPurpose, setSecretPurpose] = useState("");
  const [secretValue, setSecretValue] = useState("");
  const [showRuns, setShowRuns] = useState(false);
  const isChat = instance.definition.trigger_kinds.includes("chat");

  async function save() {
    try {
      await automationPlatformService.updateTenantInstance(tenantId, instance.id, {
        row_version: instance.row_version,
        status,
        config: JSON.parse(config) as Record<string, unknown>,
        ...(isChat
          ? {
              allowed_origins: origins
                .split("\n")
                .map((v) => v.trim())
                .filter(Boolean),
            }
          : {}),
      });
      toast("Instância salva.");
      onChanged();
    } catch (err) {
      toastError(err, "Não foi possível salvar a instância.");
    }
  }

  async function provision(environment: BindingEnvironment) {
    try {
      const result = await automationPlatformService.provisionWorkflow(
        tenantId,
        instance.id,
        environment,
      );
      setProvisioned(result.secret);
      toast(
        result.reused
          ? "Esta organização já tinha o workflow — nada foi duplicado."
          : "Workflow criado no n8n e vinculado (pausado). Teste e ative em Workflows.",
      );
      onChanged();
    } catch (err) {
      toastError(err, "Não foi possível criar o workflow no n8n.");
    }
  }

  async function trigger() {
    try {
      const result = await automationPlatformService.triggerInstance(
        tenantId,
        instance.id,
        crypto.randomUUID(),
      );
      toast(result.replayed ? "Este disparo já tinha sido feito." : "Execução criada.");
      setShowRuns(true);
    } catch (err) {
      toastError(err, "Não foi possível disparar.");
    }
  }

  async function saveQuotas() {
    try {
      await automationPlatformService.replaceQuotas(tenantId, instance.id, quotas);
      toast("Franquias salvas.");
      onChanged();
    } catch (err) {
      toastError(err, "Não foi possível salvar as franquias.");
    }
  }

  async function saveSecret() {
    try {
      await automationPlatformService.putSecret(tenantId, instance.id, secretPurpose, secretValue);
      setSecretValue("");
      toast("Credencial salva (cifrada).");
      onChanged();
    } catch (err) {
      toastError(err, "Não foi possível salvar a credencial.");
    }
  }

  async function removeSecret(purpose: string) {
    try {
      await automationPlatformService.deleteSecret(tenantId, instance.id, purpose);
      onChanged();
    } catch (err) {
      toastError(err, "Não foi possível remover a credencial.");
    }
  }

  return (
    <section className={styles.panel}>
      <h2 className={styles.panelTitle}>
        {instance.display_name}{" "}
        <span className={styles.muted}>
          {instance.definition.key} v{instance.definition.version} ·{" "}
          {INSTANCE_STATUS_LABELS[instance.status]}
        </span>
      </h2>
      <div className={styles.formGrid}>
        <label>
          Status
          <select
            className={styles.select}
            value={status}
            onChange={(e) => setStatus(e.target.value as InstanceStatus)}
          >
            {Object.entries(INSTANCE_STATUS_LABELS).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </label>
        <label>
          Configuração (JSON)
          <textarea
            className={`${styles.input} ${styles.codeArea}`}
            rows={6}
            value={config}
            onChange={(e) => setConfig(e.target.value)}
          />
        </label>
        {isChat && (
          <label>
            Origens do chat (uma por linha)
            <textarea
              className={styles.input}
              rows={3}
              value={origins}
              onChange={(e) => setOrigins(e.target.value)}
            />
          </label>
        )}
      </div>
      {instance.public_key && (
        <p className={styles.muted}>
          Chave pública do widget: <code className={styles.code}>{instance.public_key}</code>
        </p>
      )}
      <div className={styles.actions}>
        <Button onClick={() => void save()}>Salvar instância</Button>
        {instance.definition.trigger_kinds.includes("manual") && instance.status === "active" && (
          <Button variant="ghost" onClick={() => void trigger()}>
            Disparar agora
          </Button>
        )}
      </div>

      <h3 className={styles.subTitle}>Workflow no n8n</h3>
      {instance.definition.workflow_mode === "shared" ? (
        <p className={styles.muted}>
          Usa o workflow COMPARTILHADO da definição (um só para todas as organizações).
        </p>
      ) : (
        <>
          <ul className={styles.plainList}>
            {bindings.filter((b) => b.status !== "retired").length === 0 && (
              <li className={styles.muted}>Nenhum workflow dedicado ainda.</li>
            )}
            {bindings
              .filter((b) => b.status !== "retired")
              .map((b) => (
                <li key={b.id}>
                  {b.environment === "qa" ? "Teste" : "Produção"} · {BINDING_STATUS[b.status]} ·{" "}
                  <code className={styles.code}>{b.webhook_url}</code>
                </li>
              ))}
          </ul>
          {provisioned && (
            <p className={styles.notice}>
              Segredo gravado no workflow (mostrado só agora, para conferência):{" "}
              <code className={styles.code}>{provisioned}</code>
            </p>
          )}
          <div className={styles.actions}>
            <Button
              variant="ghost"
              disabled={!instance.definition.has_template}
              onClick={() => void provision("qa")}
            >
              Criar workflow de teste no n8n
            </Button>
            <Button
              variant="ghost"
              disabled={!instance.definition.has_template}
              onClick={() => void provision("production")}
            >
              Criar workflow de produção no n8n
            </Button>
          </div>
          {!instance.definition.has_template && (
            <p className={styles.muted}>
              A definição não tem modelo do n8n: cadastre o modelo no Catálogo ou vincule o
              workflow manualmente em Workflows.
            </p>
          )}
        </>
      )}

      <h3 className={styles.subTitle}>Franquias</h3>
      <table className={`${styles.table} gsm-cards`}>
        <tbody>
          {quotas.map((q, i) => (
            <tr key={`${q.metric}:${q.period}:${i}`}>
              <td data-label="Métrica">
                <select
                  className={styles.select}
                  aria-label={`Métrica da franquia ${i + 1}`}
                  value={q.metric}
                  onChange={(e) =>
                    setQuotas(quotas.map((x, j) => (j === i ? { ...x, metric: e.target.value as UsageMetric } : x)))
                  }
                >
                  {METRICS.map((m) => (
                    <option key={m} value={m}>
                      {METRIC_LABELS[m]}
                    </option>
                  ))}
                </select>
              </td>
              <td data-label="Período">
                <select
                  className={styles.select}
                  aria-label={`Período da franquia ${i + 1}`}
                  value={q.period}
                  onChange={(e) =>
                    setQuotas(quotas.map((x, j) => (j === i ? { ...x, period: e.target.value as UsagePeriod } : x)))
                  }
                >
                  <option value="cycle">ciclo de 30 dias</option>
                  <option value="month">mês</option>
                  <option value="day">dia</option>
                </select>
              </td>
              <td data-label="Limite">
                <input
                  className={styles.input}
                  aria-label={`Limite da franquia ${i + 1}`}
                  type="number"
                  min={0}
                  value={q.limit}
                  onChange={(e) =>
                    setQuotas(quotas.map((x, j) => (j === i ? { ...x, limit: Number(e.target.value) } : x)))
                  }
                />
              </td>
              <td data-label="Ao esgotar">
                <select
                  className={styles.select}
                  aria-label={`Ao esgotar a franquia ${i + 1}`}
                  value={q.on_exceed}
                  onChange={(e) =>
                    setQuotas(quotas.map((x, j) => (j === i ? { ...x, on_exceed: e.target.value as OnExceed } : x)))
                  }
                >
                  <option value="fallback">Ao esgotar: mensagem padrão</option>
                  <option value="block">Ao esgotar: bloquear</option>
                  <option value="allow_and_flag">Ao esgotar: permitir e sinalizar</option>
                </select>
              </td>
              <td data-actions>
                <Button variant="ghost" onClick={() => setQuotas(quotas.filter((_, j) => j !== i))}>
                  Remover
                </Button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className={styles.actions}>
        <Button
          variant="ghost"
          onClick={() =>
            setQuotas([...quotas, { metric: "conversations", period: "month", limit: 100, on_exceed: "fallback" }])
          }
        >
          Adicionar franquia
        </Button>
        <Button onClick={() => void saveQuotas()}>Salvar franquias</Button>
      </div>

      <h3 className={styles.subTitle}>Credenciais do cliente (só escrita)</h3>
      <ul className={styles.plainList}>
        {instance.secrets.map((s) => (
          <li key={s.purpose}>
            <code className={styles.code}>{s.purpose}</code> {s.hint} ·{" "}
            {formatDateTime(s.rotated_at ?? s.created_at)}{" "}
            <Button variant="ghost" onClick={() => void removeSecret(s.purpose)}>
              Remover
            </Button>
          </li>
        ))}
      </ul>
      <div className={styles.formGrid}>
        <label>
          Finalidade (ex.: telegram_bot)
          <input
            className={styles.input}
            value={secretPurpose}
            onChange={(e) => setSecretPurpose(e.target.value)}
          />
        </label>
        <label>
          Valor
          <input
            className={styles.input}
            type="password"
            autoComplete="off"
            value={secretValue}
            onChange={(e) => setSecretValue(e.target.value)}
          />
        </label>
      </div>
      <div className={styles.actions}>
        <Button onClick={() => void saveSecret()} disabled={!secretPurpose || !secretValue}>
          Salvar credencial
        </Button>
        <Button variant="ghost" onClick={() => setShowRuns((v) => !v)}>
          {showRuns ? "Ocultar execuções" : "Ver execuções"}
        </Button>
      </div>
      {showRuns && <PlatformRuns tenantId={tenantId} instanceId={instance.id} />}
    </section>
  );
}

function PlatformRuns({ tenantId, instanceId }: { tenantId: string; instanceId: string }) {
  const runs = useAsyncResource(
    () => automationPlatformService.listPlatformRuns(tenantId, instanceId),
    [tenantId, instanceId],
  );
  if (runs.loading && !runs.data) return <p className={styles.muted}>Carregando…</p>;
  if (!runs.data || runs.data.length === 0)
    return <p className={styles.muted}>Nenhuma execução ainda.</p>;
  return (
    <div className={styles.tableWrap}>
      <table className={`${styles.table} gsm-cards`}>
        <thead>
          <tr>
            <th>Quando</th>
            <th>Origem</th>
            <th>Status</th>
            <th>Tentativas</th>
            <th>n8n</th>
            <th>Ações</th>
            <th>Erro</th>
          </tr>
        </thead>
        <tbody>
          {runs.data.map((r) => (
            <tr key={r.id}>
              <td data-primary>{formatDateTime(r.created_at)}</td>
              <td data-label="Origem">{r.event_type ?? r.trigger}</td>
              <td data-label="Status">{RUN_STATUS_LABELS[r.status]}</td>
              <td data-label="Tentativas">
                {r.attempts_detail
                  .map((a) => `${a.outcome}${a.status_code ? ` ${a.status_code}` : ""}`)
                  .join(" → ") || "—"}
              </td>
              <td data-label="n8n">{r.n8n_execution_id ?? "—"}</td>
              <td data-label="Ações">{r.actions.map((a) => `${a.type}: ${a.outcome}`).join(", ") || "—"}</td>
              <td data-label="Erro">{r.error_code ?? "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
