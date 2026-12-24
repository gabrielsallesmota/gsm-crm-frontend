import { useState } from "react";
import { Button } from "../common/Button";
import { Modal } from "../common/Modal";
import { useAsyncResource } from "../../hooks/useAsyncResource";
import { automationPlatformService } from "../../services/AutomationPlatformService";
import { formatDateTime, formatDay } from "../../utils/datetime";
import {
  CONTRACT_STATUS_LABELS,
  HANDLING_LABELS,
  INSTANCE_STATUS_LABELS,
  METRIC_LABELS,
  PERIOD_LABELS,
  RUN_STATUS_LABELS,
  SERVICE_KIND_LABELS,
  SERVICE_STATUS_LABELS,
  type ConversationFilters,
  type ConversationItem,
  type TenantInstance,
  type UsageCycle,
  type UsageLine,
} from "../../types/automationPlatform";
import styles from "./Automations.module.css";

const number = (n: number) => n.toLocaleString("pt-BR");

/**
 * Configurações → Serviços contratados (feature `automations`). SOMENTE LEITURA: cada serviço
 * que a GSM opera para a empresa, com a vigência do contrato, o ciclo de 30 dias da franquia
 * (base, extras, consumo, saldo e próxima renovação), o histórico de ciclos, as execuções e — no
 * chatbot — as conversas. Configuração, credenciais, workflow e valores do contrato nunca chegam
 * aqui (o backend não devolve).
 */
export function ContractedServices() {
  const state = useAsyncResource(() => automationPlatformService.listInstances(), []);

  if (state.notImplemented) {
    return <p className={styles.detail}>Os serviços contratados não aparecem na demonstração.</p>;
  }
  return (
    <section className={styles.contracted} aria-label="Serviços contratados">
      {state.error && <p className={styles.fieldError}>{state.error.message}</p>}
      {state.loading && !state.data && <p className={styles.detail}>Carregando…</p>}
      {state.data && state.data.length === 0 && (
        <p className={styles.detail}>Nenhum serviço contratado ainda.</p>
      )}
      {state.data && state.data.length > 0 && (
        <ul className={styles.list}>
          {state.data.map((instance) => (
            <ServiceCard key={instance.id} instance={instance} />
          ))}
        </ul>
      )}
    </section>
  );
}

function ServiceCard({ instance }: { instance: TenantInstance }) {
  const [panel, setPanel] = useState<"none" | "runs" | "cycles" | "conversations">("none");
  const contract = useAsyncResource(
    () => automationPlatformService.contract(instance.id),
    [instance.id],
  );
  const cycles = useAsyncResource(
    () => automationPlatformService.cycles(instance.id),
    [instance.id],
  );
  const usage = useAsyncResource(() => automationPlatformService.usage(instance.id), [instance.id]);
  const isChat = instance.service_kind === "chatbot";
  const current = cycles.data?.[0];
  const otherLines = (usage.data ?? []).filter((line) => line.period !== "cycle");
  const titleId = `service-${instance.id}`;

  function toggle(next: typeof panel) {
    setPanel((p) => (p === next ? "none" : next));
  }

  return (
    <li className={styles.card} aria-labelledby={titleId}>
      <div className={styles.cardHead}>
        <div>
          <h2 id={titleId} className={styles.cardTitle}>
            {instance.display_name}
          </h2>
          <p className={styles.summary}>{SERVICE_KIND_LABELS[instance.service_kind]}</p>
          {instance.description && <p className={styles.detail}>{instance.description}</p>}
        </div>
        <span
          className={`${styles.badge} ${instance.status === "active" ? styles.badgeOk : styles.badgeIdle}`}
        >
          {INSTANCE_STATUS_LABELS[instance.status]}
        </span>
      </div>

      <dl className={styles.facts}>
        <div>
          <dt>Contrato</dt>
          <dd>
            {contract.data
              ? `${contract.data.reference} · ${CONTRACT_STATUS_LABELS[contract.data.status]}`
              : contract.loading
                ? "…"
                : "Sem contrato vinculado"}
          </dd>
        </div>
        {contract.data && (
          <>
            <div>
              <dt>Vigência</dt>
              <dd>
                {formatDay(contract.data.starts_on)} a{" "}
                {contract.data.ends_on ? formatDay(contract.data.ends_on) : "sem data de término"}
              </dd>
            </div>
            <div>
              <dt>Serviço desde</dt>
              <dd>
                {formatDay(contract.data.service_starts_on)} ·{" "}
                {SERVICE_STATUS_LABELS[contract.data.service_status]}
              </dd>
            </div>
          </>
        )}
      </dl>
      {contract.data && !contract.data.in_force && (
        <p className={styles.fieldError}>
          O contrato não está vigente: o serviço fica parado até a GSM renovar ou reativar.
        </p>
      )}

      {current && <CycleSummary cycle={current} />}
      {otherLines.length > 0 && <UsageBars lines={otherLines} />}

      <div className={styles.cardActions}>
        {(cycles.data?.length ?? 0) > 1 && (
          <Button onClick={() => toggle("cycles")}>
            {panel === "cycles" ? "Ocultar ciclos anteriores" : "Ciclos anteriores"}
          </Button>
        )}
        {isChat && (
          <Button onClick={() => toggle("conversations")}>
            {panel === "conversations" ? "Ocultar conversas" : "Conversas"}
          </Button>
        )}
        <Button onClick={() => toggle("runs")}>
          {panel === "runs" ? "Ocultar execuções" : "Execuções"}
        </Button>
      </div>
      {panel === "cycles" && cycles.data && <CycleHistory cycles={cycles.data.slice(1)} />}
      {panel === "runs" && <RunsList instanceId={instance.id} />}
      {panel === "conversations" && <Conversations instanceId={instance.id} />}
    </li>
  );
}

export function CycleSummary({ cycle }: { cycle: UsageCycle }) {
  const pct = Math.min(100, cycle.percent_used);
  return (
    <div className={styles.cycle}>
      <p className={styles.summary}>
        Ciclo atual: {formatDateTime(cycle.cycle_start)} até {formatDateTime(cycle.cycle_end)} ·
        renova em {formatDateTime(cycle.next_renewal)}
      </p>
      <ul className={styles.usage} aria-label="Franquia de conversas do ciclo">
        <li className={styles.usageRow}>
          <span>
            Conversas: {number(cycle.used)} de {number(cycle.limit)}
            {cycle.extra_limit > 0 &&
              ` (franquia ${number(cycle.base_limit)} + ${number(cycle.extra_limit)} extras)`}
          </span>
          <span className={styles.usageValue}>saldo {number(cycle.balance)}</span>
          <span
            className={styles.usageTrack}
            role="progressbar"
            aria-valuenow={pct}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={`Conversas: ${pct}% da franquia do ciclo`}
          >
            <span
              className={`${styles.usageFill} ${pct >= 90 ? styles.usageHigh : ""}`}
              style={{ width: `${pct}%` }}
            />
          </span>
        </li>
      </ul>
      {cycle.reserved > 0 && (
        <p className={styles.detail}>{number(cycle.reserved)} conversa(s) em andamento.</p>
      )}
    </div>
  );
}

export function CycleHistory({ cycles }: { cycles: UsageCycle[] }) {
  if (cycles.length === 0) return <p className={styles.detail}>Nenhum ciclo anterior.</p>;
  return (
    <table className={`${styles.runs} gsm-cards`}>
      <caption className="sr-only">Ciclos anteriores</caption>
      <thead>
        <tr>
          <th>Ciclo</th>
          <th>Franquia</th>
          <th>Extras</th>
          <th>Usadas</th>
          <th>Saldo</th>
        </tr>
      </thead>
      <tbody>
        {cycles.map((c) => (
          <tr key={c.cycle_start}>
            <td data-primary>
              {formatDateTime(c.cycle_start)} – {formatDateTime(c.cycle_end)}
            </td>
            <td data-label="Franquia">{number(c.base_limit)}</td>
            <td data-label="Extras">{number(c.extra_limit)}</td>
            <td data-label="Usadas">{number(c.used)}</td>
            <td data-label="Saldo">{number(c.balance)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function UsageBars({ lines }: { lines: UsageLine[] }) {
  return (
    <ul className={styles.usage} aria-label="Consumo do período">
      {lines.map((line) => {
        const pct =
          line.limit && line.limit > 0
            ? Math.min(100, Math.round(((line.used + line.reserved) / line.limit) * 100))
            : null;
        return (
          <li key={`${line.metric}:${line.period}`} className={styles.usageRow}>
            <span>
              {METRIC_LABELS[line.metric]} {PERIOD_LABELS[line.period]}
            </span>
            <span className={styles.usageValue}>
              {number(line.used)}
              {line.limit !== null && ` de ${number(line.limit)}`}
            </span>
            {pct !== null && (
              <span
                className={styles.usageTrack}
                role="progressbar"
                aria-valuenow={pct}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label={`${METRIC_LABELS[line.metric]}: ${pct}% da franquia`}
              >
                <span
                  className={`${styles.usageFill} ${pct >= 90 ? styles.usageHigh : ""}`}
                  style={{ width: `${pct}%` }}
                />
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function RunsList({ instanceId }: { instanceId: string }) {
  const runs = useAsyncResource(() => automationPlatformService.listRuns(instanceId), [instanceId]);
  if (runs.loading && !runs.data) return <p className={styles.detail}>Carregando…</p>;
  if (runs.error) return <p className={styles.fieldError}>{runs.error.message}</p>;
  if (!runs.data || runs.data.items.length === 0)
    return <p className={styles.detail}>Nenhuma execução ainda.</p>;
  return (
    <table className={`${styles.runs} gsm-cards`}>
      <caption className="sr-only">Execuções</caption>
      <thead>
        <tr>
          <th>Quando</th>
          <th>Origem</th>
          <th>Situação</th>
          <th>Detalhe</th>
        </tr>
      </thead>
      <tbody>
        {runs.data.items.map((run) => (
          <tr key={run.id}>
            <td data-primary>{formatDateTime(run.created_at)}</td>
            <td data-label="Origem">{run.event_type ?? run.trigger}</td>
            <td data-label="Situação">{RUN_STATUS_LABELS[run.status]}</td>
            <td data-label="Detalhe">
              {run.error_message ?? (run.duration_ms !== null ? `${run.duration_ms} ms` : "—")}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Conversations({ instanceId }: { instanceId: string }) {
  const [draft, setDraft] = useState<ConversationFilters>({});
  const [filters, setFilters] = useState<ConversationFilters>({});
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<ConversationItem | null>(null);
  const list = useAsyncResource(
    () => automationPlatformService.conversations(instanceId, filters, page),
    [instanceId, JSON.stringify(filters), page],
  );
  const pages = list.data ? Math.max(1, Math.ceil(list.data.total / list.data.page_size)) : 1;

  return (
    <div className={styles.conversations}>
      <form
        className={styles.filters}
        onSubmit={(e) => {
          e.preventDefault();
          setPage(1);
          setFilters({
            ...draft,
            since: draft.since ? `${draft.since}T00:00:00` : undefined,
            until: draft.until ? `${draft.until}T23:59:59` : undefined,
          });
        }}
      >
        <label className={styles.configField}>
          De
          <input
            type="date"
            value={draft.since ?? ""}
            onChange={(e) => setDraft((d) => ({ ...d, since: e.target.value || undefined }))}
          />
        </label>
        <label className={styles.configField}>
          Até
          <input
            type="date"
            value={draft.until ?? ""}
            onChange={(e) => setDraft((d) => ({ ...d, until: e.target.value || undefined }))}
          />
        </label>
        <label className={styles.configField}>
          Contato
          <input
            type="search"
            maxLength={80}
            value={draft.q ?? ""}
            placeholder="Nome ou telefone"
            onChange={(e) => setDraft((d) => ({ ...d, q: e.target.value || undefined }))}
          />
        </label>
        <label className={styles.configField}>
          Situação
          <select
            value={draft.handling ?? ""}
            onChange={(e) =>
              setDraft((d) => ({
                ...d,
                handling: (e.target.value || undefined) as ConversationFilters["handling"],
              }))
            }
          >
            <option value="">Todas</option>
            {Object.entries(HANDLING_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <Button type="submit">Filtrar</Button>
      </form>

      {list.error && <p className={styles.fieldError}>{list.error.message}</p>}
      {list.loading && !list.data && <p className={styles.detail}>Carregando…</p>}
      {list.data && list.data.items.length === 0 && (
        <p className={styles.detail}>Nenhuma conversa no período.</p>
      )}
      {list.data && list.data.items.length > 0 && (
        <table className={`${styles.runs} gsm-cards`}>
          <caption className="sr-only">Conversas do chatbot</caption>
          <thead>
            <tr>
              <th>Início</th>
              <th>Contato</th>
              <th>Situação</th>
              <th>Mensagens</th>
              <th>Última</th>
              <th>
                <span className="sr-only">Ações</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {list.data.items.map((c) => (
              <tr key={c.id}>
                <td data-primary>{formatDateTime(c.started_at)}</td>
                <td data-label="Contato">{c.contact ?? "Visitante"}</td>
                <td data-label="Situação">
                  {HANDLING_LABELS[c.handling]}
                  {c.handoff_requested_at && " · pediu atendimento"}
                </td>
                <td data-label="Mensagens">{c.message_count}</td>
                <td data-label="Última">{c.last_preview ?? "—"}</td>
                <td data-actions>
                  <Button onClick={() => setOpen(c)}>Abrir</Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {pages > 1 && (
        <div className={styles.cardActions}>
          <Button disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
            Anterior
          </Button>
          <span className={styles.detail}>
            Página {page} de {pages}
          </span>
          <Button disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>
            Próxima
          </Button>
        </div>
      )}
      {open && (
        <ConversationModal
          instanceId={instanceId}
          conversation={open}
          onClose={() => setOpen(null)}
        />
      )}
    </div>
  );
}

const AUTHOR_LABELS = { visitor: "Visitante", bot: "IA", agent: "Equipe" } as const;

function ConversationModal({
  instanceId,
  conversation,
  onClose,
}: {
  instanceId: string;
  conversation: ConversationItem;
  onClose: () => void;
}) {
  const lines = useAsyncResource(
    () => automationPlatformService.conversationMessages(instanceId, conversation.id),
    [instanceId, conversation.id],
  );
  return (
    <Modal
      title={conversation.contact ?? "Visitante"}
      subtitle={`Iniciada em ${formatDateTime(conversation.started_at)}`}
      onClose={onClose}
    >
      {lines.error && <p className={styles.fieldError}>{lines.error.message}</p>}
      {lines.loading && !lines.data && <p className={styles.detail}>Carregando…</p>}
      {lines.data && (
        <ol className={styles.transcript}>
          {lines.data.map((line) => (
            <li key={line.id} className={styles[`line_${line.author}`]}>
              <span className={styles.lineMeta}>
                {AUTHOR_LABELS[line.author]} · {formatDateTime(line.at)}
              </span>
              <span>{line.text}</span>
            </li>
          ))}
        </ol>
      )}
    </Modal>
  );
}
