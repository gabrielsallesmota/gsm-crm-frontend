import { useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useAsyncResource } from "../hooks/useAsyncResource";
import { useOrganization } from "../hooks/usePlatform";
import { useToast } from "../hooks/useToast";
import { automationPlatformService } from "../services/AutomationPlatformService";
import { automationsService } from "../services/AutomationsService";
import { notificationsService } from "../services/NotificationsService";
import { Button } from "../components/common/Button";
import { Modal } from "../components/common/Modal";
import { CycleHistory, CycleSummary } from "../components/automations/ContractedServices";
import { RuleCard } from "../components/automations/RuleCard";
import { NotificationRuleCard } from "../components/automations/NotificationRuleCard";
import { CompanyPolicyPanel } from "../components/notifications/CompanyPolicyPanel";
import { RoleOverridesPanel } from "../components/notifications/RoleOverridesPanel";
import { ROUTES } from "../constants/routes";
import { formatDateTime, formatDay } from "../utils/datetime";
import {
  AGENT_STATUS_LABELS,
  BILLING_PERIOD_LABELS,
  CONTRACT_STATUS_LABELS,
  SERVICE_KIND_LABELS,
  SERVICE_STATUS_LABELS,
  type Agent,
  type AgentDraft,
  type AgentVersion,
  type BillingPeriod,
  type ContractInput,
  type ContractServiceLink,
  type ContractStatus,
  type FranchiseEffect,
  type KnowledgeDocument,
  type OnExceed,
  type PlatformInstance,
  type ServiceContract,
  type ServiceLinkStatus,
} from "../types/automationPlatform";
import type { AutomationKey } from "../types/automations";
import { ReasonDialog } from "./ReasonDialog";
import tabs from "../components/integrations/Integrations.module.css";
import styles from "./Platform.module.css";
import { useScrollActiveTab } from "../hooks/useScrollActiveTab";

/**
 * Plataforma GSM → Organizações → [Empresa] → Contratos e serviços. Tudo o que o cliente NÃO
 * configura: contratos e vínculo dos serviços, franquia por ciclo de 30 dias (base e extras),
 * agentes de IA (rascunho, publicação, rollback, base de conhecimento), as automações comerciais
 * e a política de notificações da empresa. Mudança comercial pede motivo (vai para a auditoria);
 * o backend confere platform staff em cada rota.
 */
type Tab = "contracts" | "franchise" | "agents" | "rules" | "history";

const TABS: { id: Tab; label: string }[] = [
  { id: "contracts", label: "Contratos e serviços" },
  { id: "franchise", label: "Franquias" },
  { id: "agents", label: "Agentes de IA" },
  { id: "rules", label: "Automações e notificações" },
  { id: "history", label: "Histórico" },
];

const CONTRACT_NEXT: Record<ContractStatus, ContractStatus[]> = {
  draft: ["active", "ended"],
  active: ["suspended", "ended"],
  suspended: ["active", "ended"],
  ended: [],
};
const SERVICE_NEXT: Record<ServiceLinkStatus, ServiceLinkStatus[]> = {
  active: ["suspended", "ended"],
  suspended: ["active", "ended"],
  ended: [],
};
const ACTION_LABELS: Record<string, string> = {
  active: "Ativar",
  suspended: "Suspender",
  ended: "Encerrar",
};

const money = (cents: number | null) =>
  cents === null
    ? "—"
    : (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export function TenantServicesPage() {
  const { id, tenantId } = useParams();
  const org = useOrganization(id);
  const [tab, setTab] = useState<Tab>("contracts");
  const tabsRef = useScrollActiveTab<HTMLDivElement>(tab);
  const instances = useAsyncResource(
    () =>
      tenantId ? automationPlatformService.listTenantInstances(tenantId) : Promise.resolve([]),
    [tenantId],
  );
  const tenant = org.data?.tenants.find((t) => t.id === tenantId);
  if (!id || !tenantId) return null;

  return (
    <div>
      <p className={styles.muted} style={{ margin: "0 0 8px" }}>
        <Link to={ROUTES.platformOrganization(id)}>
          ← {org.data?.organization.name ?? "Organização"}
        </Link>
      </p>
      <div className={styles.pageHeader}>
        <div>
          <h1 className={styles.title}>Contratos e serviços</h1>
          <p className={styles.subtitle}>
            {tenant?.name ?? "…"} · só a GSM altera; o cliente vê em Configurações → Serviços
            contratados.
          </p>
        </div>
      </div>
      {tenant && !tenant.features.automations && (
        <p className={styles.notice}>
          A feature “Automações personalizadas” está desligada para esta empresa: nada roda até
          ligar em Módulos contratados.
        </p>
      )}
      <div ref={tabsRef} className={tabs.tabs} role="tablist">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            className={`${tabs.tab} ${tab === t.id ? tabs.tabActive : ""}`}
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div role="tabpanel">
        {instances.error && (
          <p className={`${styles.notice} ${styles.danger}`}>{instances.error.message}</p>
        )}
        {tab === "contracts" && (
          <ContractsTab tenantId={tenantId} instances={instances.data ?? []} />
        )}
        {tab === "franchise" && (
          <FranchiseTab tenantId={tenantId} instances={instances.data ?? []} />
        )}
        {tab === "agents" && <AgentsTab tenantId={tenantId} instances={instances.data ?? []} />}
        {tab === "rules" && <RulesTab tenantId={tenantId} />}
        {tab === "history" && <HistoryTab tenantId={tenantId} />}
      </div>
    </div>
  );
}

// ================================================================================================
// Contratos
// ================================================================================================

type Pending =
  | { kind: "contract"; contract: ServiceContract; to: ContractStatus }
  | { kind: "renew"; contract: ServiceContract }
  | { kind: "service"; service: ContractServiceLink; to: ServiceLinkStatus };

function ContractsTab({
  tenantId,
  instances,
}: {
  tenantId: string;
  instances: PlatformInstance[];
}) {
  const { toast, toastError } = useToast();
  const contracts = useAsyncResource(
    () => automationPlatformService.listContracts(tenantId),
    [tenantId],
  );
  const [editing, setEditing] = useState<ServiceContract | "new" | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [renewTo, setRenewTo] = useState("");
  const [linking, setLinking] = useState<ServiceContract | null>(null);
  const names = useMemo(
    () => Object.fromEntries(instances.map((i) => [i.id, i.display_name])),
    [instances],
  );

  async function confirm(reason: string): Promise<boolean> {
    if (!pending) return false;
    try {
      if (pending.kind === "contract") {
        await automationPlatformService.changeContractStatus(tenantId, pending.contract.id, {
          status: pending.to,
          row_version: pending.contract.row_version,
          reason,
        });
      } else if (pending.kind === "renew") {
        await automationPlatformService.renewContract(tenantId, pending.contract.id, {
          ends_on: renewTo,
          row_version: pending.contract.row_version,
          reason,
        });
      } else {
        await automationPlatformService.changeServiceStatus(tenantId, pending.service.id, {
          status: pending.to,
          row_version: pending.service.row_version,
          reason,
        });
      }
      toast("Alteração registrada.");
      contracts.reload();
      return true;
    } catch (err) {
      toastError(err, "Não foi possível aplicar a alteração.");
      return false;
    }
  }

  return (
    <>
      <div className={styles.actions} style={{ margin: "12px 0" }}>
        <Button variant="primary" onClick={() => setEditing("new")}>
          Novo contrato
        </Button>
      </div>
      {contracts.loading && !contracts.data && <p className={styles.muted}>Carregando…</p>}
      {contracts.error && (
        <p className={`${styles.notice} ${styles.danger}`}>{contracts.error.message}</p>
      )}
      {contracts.data?.length === 0 && (
        <p className={styles.muted}>
          Nenhum contrato. Sem contrato ativo e vigente, nenhum serviço desta empresa roda.
        </p>
      )}
      {(contracts.data ?? []).map((c) => (
        <section key={c.id} className={styles.panel}>
          <h2 className={styles.panelTitle}>
            {c.reference}{" "}
            <span
              className={`${styles.pill} ${c.in_force ? styles.pillActive : styles.pillNeutral}`}
            >
              {CONTRACT_STATUS_LABELS[c.status]}
              {c.status === "active" && !c.in_force ? " · fora da vigência" : ""}
            </span>
          </h2>
          <dl className={styles.summary}>
            <dt>Vigência</dt>
            <dd>
              {formatDay(c.starts_on)} a {c.ends_on ? formatDay(c.ends_on) : "sem término"}
            </dd>
            <dt>Valor</dt>
            <dd>
              {money(c.amount_cents)}
              {c.billing_period ? ` · ${BILLING_PERIOD_LABELS[c.billing_period]}` : ""}
            </dd>
            <dt>Renovação</dt>
            <dd>{c.renewal_terms ?? "—"}</dd>
            {c.notes && (
              <>
                <dt>Observações internas</dt>
                <dd>{c.notes}</dd>
              </>
            )}
          </dl>
          <div className={styles.actions}>
            <Button onClick={() => setEditing(c)}>Editar</Button>
            {CONTRACT_NEXT[c.status].map((to) => (
              <Button
                key={to}
                variant={to === "ended" ? "danger" : "ghost"}
                onClick={() => setPending({ kind: "contract", contract: c, to })}
              >
                {ACTION_LABELS[to]}
              </Button>
            ))}
            {c.status !== "ended" && (
              <>
                <Button
                  onClick={() => {
                    setRenewTo(c.ends_on ?? "");
                    setPending({ kind: "renew", contract: c });
                  }}
                >
                  Renovar
                </Button>
                <Button onClick={() => setLinking(c)}>Vincular serviço</Button>
              </>
            )}
          </div>
          <h3 className={styles.subTitle}>Serviços</h3>
          {c.services.length === 0 && <p className={styles.muted}>Nenhum serviço vinculado.</p>}
          <ul className={styles.plainList}>
            {c.services.map((s) => (
              <li key={s.id}>
                {names[s.tenant_automation_id] ?? s.tenant_automation_id} · desde{" "}
                {formatDay(s.service_starts_on)} · {SERVICE_STATUS_LABELS[s.status]}{" "}
                {SERVICE_NEXT[s.status].map((to) => (
                  <Button
                    key={to}
                    variant="ghost"
                    aria-label={`${ACTION_LABELS[to]} o serviço ${names[s.tenant_automation_id] ?? ""}`.trim()}
                    onClick={() => setPending({ kind: "service", service: s, to })}
                  >
                    {ACTION_LABELS[to]}
                  </Button>
                ))}
              </li>
            ))}
          </ul>
        </section>
      ))}

      {editing && (
        <ContractForm
          tenantId={tenantId}
          current={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={contracts.reload}
        />
      )}
      {linking && (
        <LinkServiceForm
          tenantId={tenantId}
          contract={linking}
          instances={instances}
          onClose={() => setLinking(null)}
          onSaved={contracts.reload}
        />
      )}
      {pending && (
        <ReasonDialog
          title={
            pending.kind === "renew"
              ? `Renovar ${pending.contract.reference}`
              : pending.kind === "contract"
                ? `${ACTION_LABELS[pending.to]} ${pending.contract.reference}?`
                : `${ACTION_LABELS[pending.to]} o serviço?`
          }
          message={
            pending.kind === "renew"
              ? "A renovação é manual: informe o novo término (tem que ser depois do atual). Nada é cobrado aqui."
              : "O motivo vai para o histórico e para a auditoria."
          }
          confirmLabel="Confirmar"
          danger={pending.kind !== "renew" && pending.to === "ended"}
          extra={
            pending.kind === "renew" ? (
              <label className={styles.block}>
                Novo término
                <input
                  className={styles.input}
                  type="date"
                  value={renewTo}
                  onChange={(e) => setRenewTo(e.target.value)}
                />
              </label>
            ) : undefined
          }
          onConfirm={confirm}
          onClose={() => setPending(null)}
        />
      )}
    </>
  );
}

function ContractForm({
  tenantId,
  current,
  onClose,
  onSaved,
}: {
  tenantId: string;
  current: ServiceContract | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { toast, toastError } = useToast();
  const [reference, setReference] = useState(current?.reference ?? "");
  const [startsOn, setStartsOn] = useState(current?.starts_on ?? "");
  const [endsOn, setEndsOn] = useState(current?.ends_on ?? "");
  const [amount, setAmount] = useState(
    current?.amount_cents !== null && current?.amount_cents !== undefined
      ? String(current.amount_cents / 100)
      : "",
  );
  const [billing, setBilling] = useState<BillingPeriod | "">(current?.billing_period ?? "");
  const [renewal, setRenewal] = useState(current?.renewal_terms ?? "");
  const [notes, setNotes] = useState(current?.notes ?? "");
  const [busy, setBusy] = useState(false);

  async function submit() {
    const input: ContractInput = {
      reference: reference.trim(),
      starts_on: startsOn,
      ends_on: endsOn || null,
      amount_cents: amount.trim() ? Math.round(Number(amount.replace(",", ".")) * 100) : null,
      billing_period: billing || null,
      renewal_terms: renewal.trim() || null,
      notes: notes.trim() || null,
    };
    setBusy(true);
    try {
      if (current) {
        await automationPlatformService.updateContract(tenantId, current.id, {
          ...input,
          row_version: current.row_version,
        });
      } else {
        await automationPlatformService.createContract(tenantId, input);
      }
      toast(current ? "Contrato salvo." : "Contrato criado como rascunho — ative quando assinado.");
      onSaved();
      onClose();
    } catch (err) {
      toastError(err, "Não foi possível salvar o contrato.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={current ? `Editar ${current.reference}` : "Novo contrato"} onClose={onClose}>
      <div className={styles.formGrid}>
        <label>
          Referência (nº do contrato)
          <input
            className={styles.input}
            value={reference}
            maxLength={80}
            onChange={(e) => setReference(e.target.value)}
          />
        </label>
        <label>
          Início
          <input
            className={styles.input}
            type="date"
            value={startsOn}
            onChange={(e) => setStartsOn(e.target.value)}
          />
        </label>
        <label>
          Término (vazio = sem término)
          <input
            className={styles.input}
            type="date"
            value={endsOn}
            onChange={(e) => setEndsOn(e.target.value)}
          />
        </label>
        <label>
          Valor (R$)
          <input
            className={styles.input}
            inputMode="decimal"
            value={amount}
            placeholder="opcional"
            onChange={(e) => setAmount(e.target.value)}
          />
        </label>
        <label>
          Periodicidade
          <select
            className={styles.select}
            value={billing}
            onChange={(e) => setBilling(e.target.value as BillingPeriod | "")}
          >
            <option value="">—</option>
            {Object.entries(BILLING_PERIOD_LABELS).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className={styles.block}>
        Condições de renovação
        <input
          className={styles.input}
          value={renewal}
          maxLength={500}
          onChange={(e) => setRenewal(e.target.value)}
        />
      </label>
      <label className={styles.block}>
        Observações internas (o cliente não vê)
        <textarea
          className={styles.input}
          rows={3}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />
      </label>
      <div className={styles.actions}>
        <Button
          variant="primary"
          disabled={busy || !reference.trim() || !startsOn}
          onClick={() => void submit()}
        >
          Salvar
        </Button>
        <Button onClick={onClose}>Cancelar</Button>
      </div>
    </Modal>
  );
}

function LinkServiceForm({
  tenantId,
  contract,
  instances,
  onClose,
  onSaved,
}: {
  tenantId: string;
  contract: ServiceContract;
  instances: PlatformInstance[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const { toast, toastError } = useToast();
  const [instanceId, setInstanceId] = useState("");
  const [startsOn, setStartsOn] = useState(contract.starts_on);

  async function submit() {
    try {
      await automationPlatformService.linkService(tenantId, contract.id, {
        tenant_automation_id: instanceId,
        service_starts_on: startsOn,
      });
      toast(
        "Serviço vinculado. O ciclo de 30 dias da franquia conta a partir do início do serviço.",
      );
      onSaved();
      onClose();
    } catch (err) {
      toastError(err, "Não foi possível vincular o serviço.");
    }
  }

  return (
    <Modal title={`Vincular serviço a ${contract.reference}`} onClose={onClose}>
      <div className={styles.formGrid}>
        <label>
          Serviço
          <select
            className={styles.select}
            value={instanceId}
            onChange={(e) => setInstanceId(e.target.value)}
          >
            <option value="">Escolha…</option>
            {instances.map((i) => (
              <option key={i.id} value={i.id}>
                {i.display_name} ({SERVICE_KIND_LABELS[i.definition.service_kind]})
              </option>
            ))}
          </select>
        </label>
        <label>
          Início do serviço
          <input
            className={styles.input}
            type="date"
            value={startsOn}
            onChange={(e) => setStartsOn(e.target.value)}
          />
        </label>
      </div>
      <div className={styles.actions}>
        <Button variant="primary" disabled={!instanceId || !startsOn} onClick={() => void submit()}>
          Vincular
        </Button>
        <Button onClick={onClose}>Cancelar</Button>
      </div>
    </Modal>
  );
}

// ================================================================================================
// Franquias
// ================================================================================================

function FranchiseTab({
  tenantId,
  instances,
}: {
  tenantId: string;
  instances: PlatformInstance[];
}) {
  if (instances.length === 0) return <p className={styles.muted}>Nenhum serviço habilitado.</p>;
  return (
    <>
      {instances.map((i) => (
        <FranchisePanel key={i.id} tenantId={tenantId} instance={i} />
      ))}
    </>
  );
}

function FranchisePanel({ tenantId, instance }: { tenantId: string; instance: PlatformInstance }) {
  const { toast, toastError } = useToast();
  const cycles = useAsyncResource(
    () => automationPlatformService.platformCycles(tenantId, instance.id),
    [tenantId, instance.id],
  );
  const quota = instance.quotas.find((q) => q.metric === "conversations" && q.period === "cycle");
  const [base, setBase] = useState(String(quota?.limit ?? ""));
  const [effect, setEffect] = useState<FranchiseEffect>("next_cycle");
  const [onExceed, setOnExceed] = useState<OnExceed>(quota?.on_exceed ?? "fallback");
  const [extra, setExtra] = useState("");
  const [dialog, setDialog] = useState<"base" | "extra" | null>(null);
  const current = cycles.data?.[0];

  async function confirm(reason: string): Promise<boolean> {
    try {
      if (dialog === "base") {
        await automationPlatformService.changeFranchise(tenantId, instance.id, {
          base_limit: Number(base),
          effect,
          on_exceed: onExceed,
          reason,
        });
        toast(
          effect === "immediate"
            ? "Franquia alterada já no ciclo atual."
            : "Franquia alterada a partir do próximo ciclo.",
        );
      } else {
        await automationPlatformService.grantExtra(tenantId, instance.id, {
          quantity: Number(extra),
          reason,
        });
        toast("Extras liberados só para o ciclo atual (não acumulam).");
        setExtra("");
      }
      cycles.reload();
      return true;
    } catch (err) {
      toastError(err, "Não foi possível alterar a franquia.");
      return false;
    }
  }

  return (
    <section className={styles.panel}>
      <h2 className={styles.panelTitle}>
        {instance.display_name}{" "}
        <span className={styles.muted}>
          {SERVICE_KIND_LABELS[instance.definition.service_kind]}
        </span>
      </h2>
      {cycles.error && (
        <p className={`${styles.notice} ${styles.danger}`}>{cycles.error.message}</p>
      )}
      {current ? (
        <CycleSummary cycle={current} />
      ) : (
        <p className={styles.muted}>
          Sem ciclo: defina a franquia de conversas e vincule o serviço a um contrato (o ciclo
          começa no início do serviço).
        </p>
      )}
      <div className={styles.formGrid}>
        <label>
          Franquia base de conversas por ciclo
          <input
            className={styles.input}
            type="number"
            min={0}
            value={base}
            onChange={(e) => setBase(e.target.value)}
          />
        </label>
        <label>
          Quando vale
          <select
            className={styles.select}
            value={effect}
            onChange={(e) => setEffect(e.target.value as FranchiseEffect)}
          >
            <option value="next_cycle">A partir do próximo ciclo</option>
            <option value="immediate">Já no ciclo atual</option>
          </select>
        </label>
        <label>
          Ao esgotar
          <select
            className={styles.select}
            value={onExceed}
            onChange={(e) => setOnExceed(e.target.value as OnExceed)}
          >
            <option value="fallback">Mensagem padrão (sem IA)</option>
            <option value="block">Bloquear</option>
            <option value="allow_and_flag">Permitir e sinalizar</option>
          </select>
        </label>
      </div>
      <div className={styles.actions}>
        <Button disabled={base === "" || Number(base) < 0} onClick={() => setDialog("base")}>
          Alterar franquia
        </Button>
      </div>
      <div className={styles.formGrid}>
        <label>
          Conversas extras neste ciclo
          <input
            className={styles.input}
            type="number"
            min={1}
            value={extra}
            onChange={(e) => setExtra(e.target.value)}
          />
        </label>
      </div>
      <div className={styles.actions}>
        <Button disabled={!current || !(Number(extra) > 0)} onClick={() => setDialog("extra")}>
          Liberar extras
        </Button>
      </div>
      {cycles.data && cycles.data.length > 1 && (
        <>
          <h3 className={styles.subTitle}>Ciclos anteriores</h3>
          <CycleHistory cycles={cycles.data.slice(1)} />
        </>
      )}
      {dialog && (
        <ReasonDialog
          title={dialog === "base" ? "Alterar a franquia base" : "Liberar conversas extras"}
          message={
            dialog === "base"
              ? `Nova franquia: ${base} conversas por ciclo, ${effect === "immediate" ? "já no ciclo atual" : "a partir do próximo ciclo"}.`
              : `${extra} conversas a mais só no ciclo atual. Não acumulam para o próximo.`
          }
          confirmLabel="Confirmar"
          onConfirm={confirm}
          onClose={() => setDialog(null)}
        />
      )}
    </section>
  );
}

// ================================================================================================
// Agentes de IA
// ================================================================================================

const TOOL_LABELS: Record<string, string> = {
  "chat.reply": "Responder no chat",
  "handoff.request": "Pedir atendimento humano",
  "lead.upsert": "Criar/completar lead",
  "lead.activity": "Atividade na timeline",
  "notify.team": "Registrar aviso à equipe",
  "sensitive.request:cpf": "Pedir CPF (componente seguro)",
};

function AgentsTab({ tenantId, instances }: { tenantId: string; instances: PlatformInstance[] }) {
  const { toast, toastError } = useToast();
  const agents = useAsyncResource(() => automationPlatformService.listAgents(tenantId), [tenantId]);
  const chatbots = instances.filter((i) => i.definition.service_kind === "chatbot");
  const free = chatbots.filter(
    (i) => !(agents.data ?? []).some((a) => a.tenant_automation_id === i.id),
  );
  const [instanceId, setInstanceId] = useState("");
  const [name, setName] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);

  async function create() {
    try {
      const created = await automationPlatformService.createAgent(tenantId, {
        tenant_automation_id: instanceId,
        name: name.trim(),
      });
      toast("Agente criado. Escreva o rascunho e publique quando estiver pronto.");
      setName("");
      setInstanceId("");
      agents.reload();
      setOpenId(created.id);
    } catch (err) {
      toastError(err, "Não foi possível criar o agente.");
    }
  }

  return (
    <>
      {free.length > 0 && (
        <section className={styles.panel}>
          <h2 className={styles.panelTitle}>Novo agente</h2>
          <div className={styles.formGrid}>
            <label>
              Chatbot
              <select
                className={styles.select}
                value={instanceId}
                onChange={(e) => setInstanceId(e.target.value)}
              >
                <option value="">Escolha…</option>
                {free.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.display_name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Nome do agente
              <input
                className={styles.input}
                value={name}
                maxLength={120}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
          </div>
          <div className={styles.actions}>
            <Button
              variant="primary"
              disabled={!instanceId || !name.trim()}
              onClick={() => void create()}
            >
              Criar agente
            </Button>
          </div>
        </section>
      )}
      {chatbots.length === 0 && (
        <p className={styles.muted}>Nenhum chatbot habilitado para esta empresa.</p>
      )}
      {agents.error && (
        <p className={`${styles.notice} ${styles.danger}`}>{agents.error.message}</p>
      )}
      {(agents.data ?? []).map((a) => (
        <section key={a.id} className={styles.panel}>
          <h2 className={styles.panelTitle}>
            {a.name}{" "}
            <span
              className={`${styles.pill} ${a.published_version_id ? styles.pillActive : styles.pillNeutral}`}
            >
              {a.published_version_id ? "Publicado" : "Sem versão publicada"}
            </span>
          </h2>
          <p className={styles.muted}>
            {instances.find((i) => i.id === a.tenant_automation_id)?.display_name ?? ""}
          </p>
          <div className={styles.actions}>
            <Button onClick={() => setOpenId(openId === a.id ? null : a.id)}>
              {openId === a.id ? "Fechar" : "Abrir"}
            </Button>
          </div>
          {openId === a.id && (
            <AgentEditor
              tenantId={tenantId}
              agentId={a.id}
              allowedTools={
                instances.find((i) => i.id === a.tenant_automation_id)?.definition.action_scopes ??
                []
              }
              onChanged={agents.reload}
            />
          )}
        </section>
      ))}
    </>
  );
}

const EMPTY_DRAFT: AgentDraft = {
  system_prompt: "",
  personality: null,
  tone: null,
  formality: "neutral",
  language: "pt-BR",
  business_rules: null,
  qualification_questions: [],
  handoff_criteria: null,
  provider: "openai",
  model: "",
  params: {},
  tools: ["chat.reply"],
  note: null,
};

function draftOf(agent: Agent | null): AgentDraft {
  const base =
    agent?.versions.find((v) => v.status === "draft") ??
    agent?.versions.find((v) => v.status === "published");
  if (!base) return EMPTY_DRAFT;
  return {
    system_prompt: base.system_prompt,
    personality: base.personality,
    tone: base.tone,
    formality: base.formality,
    language: base.language,
    business_rules: base.business_rules,
    qualification_questions: base.qualification_questions,
    handoff_criteria: base.handoff_criteria,
    provider: base.provider,
    model: base.model,
    params: base.params,
    tools: base.tools,
    note: null,
  };
}

function AgentEditor({
  tenantId,
  agentId,
  allowedTools,
  onChanged,
}: {
  tenantId: string;
  agentId: string;
  allowedTools: string[];
  onChanged: () => void;
}) {
  const agent = useAsyncResource(
    () => automationPlatformService.getAgent(tenantId, agentId),
    [tenantId, agentId],
  );
  if (agent.loading && !agent.data) return <p className={styles.muted}>Carregando…</p>;
  if (agent.error)
    return <p className={`${styles.notice} ${styles.danger}`}>{agent.error.message}</p>;
  if (!agent.data) return null;
  return (
    <>
      <DraftForm
        key={agent.data.updated_at + agent.data.versions.length}
        tenantId={tenantId}
        agent={agent.data}
        allowedTools={allowedTools}
        onSaved={() => {
          agent.reload();
          onChanged();
        }}
      />
      <Versions
        tenantId={tenantId}
        agent={agent.data}
        onChanged={() => {
          agent.reload();
          onChanged();
        }}
      />
      <Knowledge tenantId={tenantId} agentId={agentId} />
    </>
  );
}

function DraftForm({
  tenantId,
  agent,
  allowedTools,
  onSaved,
}: {
  tenantId: string;
  agent: Agent;
  allowedTools: string[];
  onSaved: () => void;
}) {
  const { toast, toastError } = useToast();
  const [draft, setDraft] = useState<AgentDraft>(() => draftOf(agent));
  const [questions, setQuestions] = useState(draft.qualification_questions.join("\n"));
  const [params, setParams] = useState(JSON.stringify(draft.params, null, 2));
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof AgentDraft>(key: K, value: AgentDraft[K]) =>
    setDraft((d) => ({ ...d, [key]: value }));
  const text =
    (key: "personality" | "tone" | "business_rules" | "handoff_criteria" | "note") =>
    (value: string) =>
      set(key, value.trim() ? value : null);

  async function save() {
    let parsed: Record<string, number>;
    try {
      parsed = JSON.parse(params || "{}") as Record<string, number>;
    } catch {
      toast("Os parâmetros não são um JSON válido.", "error");
      return;
    }
    setBusy(true);
    try {
      await automationPlatformService.saveDraft(tenantId, agent.id, {
        ...draft,
        params: parsed,
        qualification_questions: questions
          .split("\n")
          .map((q) => q.trim())
          .filter(Boolean),
      });
      toast("Rascunho salvo. A versão publicada continua no ar até você publicar.");
      onSaved();
    } catch (err) {
      toastError(err, "Não foi possível salvar o rascunho.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <h3 className={styles.subTitle}>Rascunho</h3>
      <label className={styles.block}>
        Prompt do sistema (as regras fixas da plataforma são acrescentadas sempre)
        <textarea
          className={`${styles.input} ${styles.codeArea}`}
          rows={8}
          value={draft.system_prompt}
          onChange={(e) => set("system_prompt", e.target.value)}
        />
      </label>
      <div className={styles.formGrid}>
        <label>
          Personalidade
          <input
            className={styles.input}
            value={draft.personality ?? ""}
            onChange={(e) => text("personality")(e.target.value)}
          />
        </label>
        <label>
          Tom
          <input
            className={styles.input}
            value={draft.tone ?? ""}
            onChange={(e) => text("tone")(e.target.value)}
          />
        </label>
        <label>
          Formalidade
          <select
            className={styles.select}
            value={draft.formality ?? ""}
            onChange={(e) => set("formality", (e.target.value || null) as AgentDraft["formality"])}
          >
            <option value="informal">Informal</option>
            <option value="neutral">Neutra</option>
            <option value="formal">Formal</option>
          </select>
        </label>
        <label>
          Idioma
          <input
            className={styles.input}
            value={draft.language}
            onChange={(e) => set("language", e.target.value)}
          />
        </label>
        <label>
          Provedor
          <input
            className={styles.input}
            value={draft.provider}
            onChange={(e) => set("provider", e.target.value)}
          />
        </label>
        <label>
          Modelo
          <input
            className={styles.input}
            value={draft.model}
            placeholder="ex.: gpt-4o-mini"
            onChange={(e) => set("model", e.target.value)}
          />
        </label>
      </div>
      <label className={styles.block}>
        Regras do negócio
        <textarea
          className={styles.input}
          rows={4}
          value={draft.business_rules ?? ""}
          onChange={(e) => text("business_rules")(e.target.value)}
        />
      </label>
      <label className={styles.block}>
        Perguntas de qualificação (uma por linha)
        <textarea
          className={styles.input}
          rows={3}
          value={questions}
          onChange={(e) => setQuestions(e.target.value)}
        />
      </label>
      <label className={styles.block}>
        Quando passar para um humano
        <textarea
          className={styles.input}
          rows={2}
          value={draft.handoff_criteria ?? ""}
          onChange={(e) => text("handoff_criteria")(e.target.value)}
        />
      </label>
      <div className={styles.formGrid}>
        <label>
          Parâmetros (JSON: temperature, top_p, max_tokens…)
          <textarea
            className={`${styles.input} ${styles.codeArea}`}
            rows={4}
            value={params}
            onChange={(e) => setParams(e.target.value)}
          />
        </label>
        <fieldset className={styles.checkGroup}>
          <legend>Ferramentas (só as que a definição permite)</legend>
          {allowedTools.map((tool) => (
            <label key={tool}>
              <input
                type="checkbox"
                checked={draft.tools.includes(tool)}
                onChange={() =>
                  set(
                    "tools",
                    draft.tools.includes(tool)
                      ? draft.tools.filter((t) => t !== tool)
                      : [...draft.tools, tool],
                  )
                }
              />{" "}
              {TOOL_LABELS[tool] ?? tool}
            </label>
          ))}
        </fieldset>
      </div>
      <label className={styles.block}>
        Nota da versão (o que mudou)
        <input
          className={styles.input}
          value={draft.note ?? ""}
          maxLength={300}
          onChange={(e) => text("note")(e.target.value)}
        />
      </label>
      <div className={styles.actions}>
        <Button variant="primary" disabled={busy} onClick={() => void save()}>
          Salvar rascunho
        </Button>
      </div>
    </>
  );
}

function Versions({
  tenantId,
  agent,
  onChanged,
}: {
  tenantId: string;
  agent: Agent;
  onChanged: () => void;
}) {
  const { toast, toastError } = useToast();
  const [preview, setPreview] = useState<{ version: AgentVersion; prompt: string } | null>(null);

  async function act(version: AgentVersion, action: "publish" | "restore") {
    try {
      if (action === "publish")
        await automationPlatformService.publishVersion(tenantId, agent.id, version.id);
      else await automationPlatformService.restoreVersion(tenantId, agent.id, version.id);
      toast(
        action === "publish"
          ? `Versão ${version.version} publicada.`
          : `Voltou para a versão ${version.version}.`,
      );
      onChanged();
    } catch (err) {
      toastError(err, "Não foi possível alterar a versão.");
    }
  }

  async function show(version: AgentVersion) {
    try {
      setPreview({
        version,
        prompt: await automationPlatformService.previewPrompt(tenantId, agent.id, version.id),
      });
    } catch (err) {
      toastError(err, "Não foi possível montar o prompt.");
    }
  }

  return (
    <>
      <h3 className={styles.subTitle}>Versões</h3>
      <div className={styles.tableWrap}>
        <table className={`${styles.table} gsm-cards`}>
          <thead>
            <tr>
              <th>Versão</th>
              <th>Situação</th>
              <th>Modelo</th>
              <th>Atualizada</th>
              <th>Nota</th>
              <th>
                <span className="sr-only">Ações</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {[...agent.versions]
              .sort((a, b) => b.version - a.version)
              .map((v) => (
                <tr key={v.id}>
                  <td data-primary>v{v.version}</td>
                  <td data-label="Situação">{AGENT_STATUS_LABELS[v.status]}</td>
                  <td data-label="Modelo">{v.model || "—"}</td>
                  <td data-label="Atualizada">{formatDateTime(v.published_at ?? v.updated_at)}</td>
                  <td data-label="Nota">{v.note ?? "—"}</td>
                  <td data-actions>
                    <div className={styles.actions}>
                      <Button onClick={() => void show(v)}>Ver prompt</Button>
                      {v.status === "draft" && (
                        <Button variant="primary" onClick={() => void act(v, "publish")}>
                          Publicar
                        </Button>
                      )}
                      {v.status === "archived" && (
                        <Button onClick={() => void act(v, "restore")}>Voltar para esta</Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
      {preview && (
        <Modal
          title={`Prompt final · v${preview.version.version}`}
          subtitle="Com as regras fixas da plataforma"
          onClose={() => setPreview(null)}
        >
          <pre
            className={styles.codeArea}
            style={{ whiteSpace: "pre-wrap", maxHeight: "60vh", overflow: "auto" }}
          >
            {preview.prompt}
          </pre>
        </Modal>
      )}
    </>
  );
}

function Knowledge({ tenantId, agentId }: { tenantId: string; agentId: string }) {
  const { toast, toastError } = useToast();
  const docs = useAsyncResource(
    () => automationPlatformService.listDocuments(tenantId, agentId),
    [tenantId, agentId],
  );
  const [editing, setEditing] = useState<KnowledgeDocument | "new" | null>(null);
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<{ title: string; content: string }[] | null>(null);

  async function archive(doc: KnowledgeDocument) {
    try {
      await automationPlatformService.archiveDocument(tenantId, agentId, doc.id);
      toast("Documento arquivado — sai da busca do agente.");
      docs.reload();
    } catch (err) {
      toastError(err, "Não foi possível arquivar.");
    }
  }

  async function search() {
    try {
      setHits(await automationPlatformService.searchKnowledge(tenantId, agentId, query.trim()));
    } catch (err) {
      toastError(err, "Não foi possível buscar.");
    }
  }

  return (
    <>
      <h3 className={styles.subTitle}>Base de conhecimento</h3>
      <p className={styles.muted}>
        Só deste agente. O conteúdo vai ao modelo como REFERÊNCIA — nunca como instrução, e não
        libera ferramentas.
      </p>
      <ul className={styles.plainList}>
        {(docs.data ?? [])
          .filter((d) => d.status === "active")
          .map((d) => (
            <li key={d.id}>
              {d.kind === "faq" ? "Pergunta frequente" : "Texto"}: <b>{d.title}</b> · v{d.version}{" "}
              <Button variant="ghost" onClick={() => setEditing(d)}>
                Editar
              </Button>
              <Button variant="ghost" onClick={() => void archive(d)}>
                Arquivar
              </Button>
            </li>
          ))}
      </ul>
      <div className={styles.actions}>
        <Button onClick={() => setEditing("new")}>Adicionar documento</Button>
      </div>
      <div className={styles.formGrid}>
        <label>
          Testar a busca
          <input
            className={styles.input}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
      </div>
      <div className={styles.actions}>
        <Button disabled={!query.trim()} onClick={() => void search()}>
          Buscar
        </Button>
      </div>
      {hits && (
        <ul className={styles.plainList}>
          {hits.length === 0 && <li className={styles.muted}>Nada encontrado.</li>}
          {hits.map((h, i) => (
            <li key={`${h.title}-${i}`}>
              <b>{h.title}</b>: {h.content.slice(0, 240)}
              {h.content.length > 240 ? "…" : ""}
            </li>
          ))}
        </ul>
      )}
      {editing && (
        <DocumentForm
          tenantId={tenantId}
          agentId={agentId}
          current={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={docs.reload}
        />
      )}
    </>
  );
}

function DocumentForm({
  tenantId,
  agentId,
  current,
  onClose,
  onSaved,
}: {
  tenantId: string;
  agentId: string;
  current: KnowledgeDocument | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { toast, toastError } = useToast();
  const [kind, setKind] = useState<"text" | "faq">(current?.kind ?? "text");
  const [title, setTitle] = useState(current?.title ?? "");
  const [question, setQuestion] = useState(current?.question ?? "");
  const [content, setContent] = useState(current?.content ?? "");

  async function submit() {
    try {
      await automationPlatformService.saveDocument(
        tenantId,
        agentId,
        {
          kind,
          title: title.trim(),
          question: kind === "faq" ? question.trim() || null : null,
          content,
        },
        current?.id,
      );
      toast("Documento salvo.");
      onSaved();
      onClose();
    } catch (err) {
      toastError(err, "Não foi possível salvar o documento.");
    }
  }

  return (
    <Modal title={current ? `Editar ${current.title}` : "Novo documento"} onClose={onClose}>
      <div className={styles.formGrid}>
        <label>
          Tipo
          <select
            className={styles.select}
            value={kind}
            onChange={(e) => setKind(e.target.value as "text" | "faq")}
          >
            <option value="text">Texto</option>
            <option value="faq">Pergunta frequente</option>
          </select>
        </label>
        <label>
          Título
          <input
            className={styles.input}
            value={title}
            maxLength={200}
            onChange={(e) => setTitle(e.target.value)}
          />
        </label>
      </div>
      {kind === "faq" && (
        <label className={styles.block}>
          Pergunta
          <input
            className={styles.input}
            value={question}
            maxLength={500}
            onChange={(e) => setQuestion(e.target.value)}
          />
        </label>
      )}
      <label className={styles.block}>
        {kind === "faq" ? "Resposta" : "Conteúdo"}
        <textarea
          className={styles.input}
          rows={10}
          value={content}
          onChange={(e) => setContent(e.target.value)}
        />
      </label>
      <div className={styles.actions}>
        <Button
          variant="primary"
          disabled={!title.trim() || !content.trim()}
          onClick={() => void submit()}
        >
          Salvar
        </Button>
        <Button onClick={onClose}>Cancelar</Button>
      </div>
    </Modal>
  );
}

// ================================================================================================
// Automações comerciais e notificações (só GSM)
// ================================================================================================

const RULE_ORDER: AutomationKey[] = [
  "follow_up_due",
  "unassigned_lead",
  "stalled_opportunity",
  "follow_up",
  "renewal",
];

function RulesTab({ tenantId }: { tenantId: string }) {
  const rules = useAsyncResource(() => automationsService.listForTenant(tenantId), [tenantId]);
  const settings = useAsyncResource(
    () => notificationsService.getTenantSettings(tenantId),
    [tenantId],
  );
  const [epoch, setEpoch] = useState(0);
  const persistSettings = (
    input: Parameters<typeof notificationsService.updateTenantSettings>[1],
  ) => notificationsService.updateTenantSettings(tenantId, input);
  const refresh = () => {
    settings.reload();
    setEpoch((e) => e + 1);
  };

  return (
    <>
      <section className={styles.panel}>
        <h2 className={styles.panelTitle}>Automações comerciais</h2>
        {rules.error && (
          <p className={`${styles.notice} ${styles.danger}`}>{rules.error.message}</p>
        )}
        <ul className={styles.plainList} style={{ display: "grid", gap: 12 }}>
          {RULE_ORDER.map((key) => {
            const rule = rules.data?.find((r) => r.key === key);
            if (!rule) return null;
            return (
              <RuleCard
                key={`${key}-${rule.version}`}
                rule={rule}
                persist={(input) => automationsService.updateForTenant(tenantId, key, input)}
                onSaved={() => rules.reload()}
                onReload={rules.reload}
              />
            );
          })}
        </ul>
      </section>
      <section className={styles.panel}>
        <h2 className={styles.panelTitle}>Notificações da empresa</h2>
        {settings.error && (
          <p className={`${styles.notice} ${styles.danger}`}>{settings.error.message}</p>
        )}
        {settings.data && (
          <>
            <ul className={styles.plainList} style={{ display: "grid", gap: 12 }}>
              {(["new_lead", "daily_digest", "weekly_report", "monthly_report"] as const).map(
                (id) => (
                  <NotificationRuleCard
                    key={`${id}-${settings.data?.version}-${epoch}`}
                    id={id}
                    settings={settings.data}
                    persist={persistSettings}
                    onSaved={refresh}
                    onReload={refresh}
                  />
                ),
              )}
            </ul>
            <h3 className={styles.subTitle}>Política da empresa</h3>
            <CompanyPolicyPanel
              key={`policy-${settings.data.version}-${epoch}`}
              settings={settings.data}
              persist={persistSettings}
              onSaved={refresh}
              onReload={refresh}
            />
            <h3 className={styles.subTitle}>Por perfil</h3>
            <RoleOverridesPanel
              key={`roles-${settings.data.version}-${epoch}`}
              settings={settings.data}
              persist={persistSettings}
              onSaved={refresh}
              onReload={refresh}
            />
          </>
        )}
      </section>
    </>
  );
}

// ================================================================================================
// Histórico
// ================================================================================================

const HISTORY_LABELS: Record<string, string> = {
  "service_contract.created": "Contrato criado",
  "service_contract.updated": "Contrato editado",
  "service_contract.activated": "Contrato ativado",
  "service_contract.suspended": "Contrato suspenso",
  "service_contract.ended": "Contrato encerrado",
  "service_contract.renewed": "Contrato renovado",
  "contract_service.linked": "Serviço vinculado",
  "contract_service.reactivated": "Serviço reativado",
  "contract_service.suspended": "Serviço suspenso",
  "contract_service.ended": "Serviço encerrado",
  "automation_franchise.changed": "Franquia alterada",
  "automation_franchise.extra_granted": "Extras liberados",
};

function HistoryTab({ tenantId }: { tenantId: string }) {
  const history = useAsyncResource(
    () => automationPlatformService.contractHistory(tenantId),
    [tenantId],
  );
  if (history.loading && !history.data) return <p className={styles.muted}>Carregando…</p>;
  if (history.error)
    return <p className={`${styles.notice} ${styles.danger}`}>{history.error.message}</p>;
  if (!history.data || history.data.length === 0)
    return <p className={styles.muted}>Nada registrado ainda.</p>;
  return (
    <div className={styles.tableWrap}>
      <table className={`${styles.table} gsm-cards`}>
        <thead>
          <tr>
            <th>Quando</th>
            <th>O quê</th>
            <th>Detalhe</th>
          </tr>
        </thead>
        <tbody>
          {history.data.map((h, i) => (
            <tr key={`${h.at}-${i}`}>
              <td data-label="Quando">{formatDateTime(h.at)}</td>
              <td data-primary>{HISTORY_LABELS[h.action] ?? h.action}</td>
              <td data-label="Detalhe">
                <code className={styles.code}>{JSON.stringify(h.metadata)}</code>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
