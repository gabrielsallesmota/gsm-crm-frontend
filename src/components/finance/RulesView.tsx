import { useId, useState } from "react";
import type { FinAccount, FinCategory, FinProfile } from "../../types/finance";
import { TRANSFER_KIND_LABEL } from "../../types/finance";
import type { Rule, RuleDestination, RuleRun, Simulation } from "../../types/financeRules";
import { Button } from "../common/Button";
import { CurrencyInput } from "../common/CurrencyInput";
import { EmptyState } from "../common/EmptyState";
import { Modal } from "../common/Modal";
import { SkeletonRows } from "../common/Skeleton";
import { useAsyncResource } from "../../hooks/useAsyncResource";
import { useToast } from "../../hooks/useToast";
import { financeService } from "../../services/FinanceService";
import { formatCents } from "../../utils/finance";
import { dayMonth, monthName } from "../../utils/financeMonth";
import { RuleEditor } from "./RuleEditor";
import form from "../common/Form.module.css";
import styles from "./Finance.module.css";

const RUN_STATUS = { pending: "Proposta", confirmed: "Confirmada", ignored: "Ignorada" } as const;

/** Regras: calculam e propõem. Nada acontece sem o dono confirmar. */
export function RulesView({
  month,
  profileId,
  version,
  profiles,
  accounts,
  categories,
  onChanged,
  onOpen,
}: {
  month: string;
  profileId: string | undefined;
  version: number;
  profiles: FinProfile[];
  accounts: FinAccount[];
  categories: FinCategory[];
  onChanged: () => void;
  onOpen: (tab: "dividas" | "planejamento") => void;
}) {
  const { toast, toastError } = useToast();
  const [editing, setEditing] = useState<Rule | "new" | null>(null);
  const [reviewing, setReviewing] = useState<RuleRun | null>(null);
  const active = profiles.filter((p) => !p.archived);
  const simulationProfile = profileId ?? (active.find((p) => p.kind === "pf") ?? active[0])?.id;

  const rules = useAsyncResource(() => financeService.listRules(profileId), [profileId, version]);
  const runs = useAsyncResource(
    () => financeService.listProposals(profileId ? { profileId } : {}),
    [profileId, version],
  );
  const simulation = useAsyncResource(
    () => (simulationProfile ? financeService.simulateRules(simulationProfile, month) : Promise.resolve(null)),
    [simulationProfile, month, version],
  );
  const goals = useAsyncResource(() => financeService.listGoals(), [version]);
  const debts = useAsyncResource(() => financeService.listDebts(), [version]);

  const list = rules.data ?? [];
  const sim = simulation.data?.month === month ? simulation.data : null;
  const pending = (runs.data ?? []).filter((r) => r.status === "pending");
  const history = (runs.data ?? []).filter((r) => r.status !== "pending");
  const profileNames = new Map(profiles.map((p) => [p.id, p.name]));
  const owed = (debts.data ?? [])
    .filter((d) => !profileId || d.profileId === profileId)
    .reduce((s, d) => s + d.balanceCents, 0);

  async function act(action: () => Promise<unknown>, ok: string, fail: string) {
    try {
      await action();
      toast(ok);
    } catch (err) {
      toastError(err, fail);
    }
    onChanged();
  }

  function describe(rule: Rule): string {
    const who = profileNames.get(rule.profileId) ?? "—";
    const from = [
      ...rule.base.transferKinds.map((k) => TRANSFER_KIND_LABEL[k].split(" (")[0]!.toLowerCase()),
      ...(rule.base.includeIncome
        ? [rule.base.categoryIds.length ? rule.base.categoryIds.map((id) => categories.find((c) => c.id === id)?.name ?? "categoria").join(", ") : "receitas"]
        : []),
    ].join(" e ");
    return rule.trigger === "on_receipt"
      ? `${who} · quando um recebimento é confirmado · sobre ${from}`
      : `${who} · no fechamento · sobra de ${from}, menos pago, pendências e regras anteriores`;
  }

  function destinationLabel(rule: Rule, d: RuleDestination): string {
    const part = d.fixedCents !== null ? formatCents(d.fixedCents) : `${(d.shareBps ?? 0) / 100}%`;
    const source = accounts.find((a) => a.id === rule.sourceAccountId)?.name ?? "—";
    if (d.type === "debt") return `Quitar a dívida ${debts.data?.find((x) => x.id === d.debtId)?.name ?? "—"} · ${part}`;
    if (d.type === "save") {
      const target = d.goalId
        ? `na meta ${goals.data?.find((g) => g.id === d.goalId)?.name ?? "—"}`
        : `na conta ${accounts.find((a) => a.id === d.accountId)?.name ?? "—"}`;
      return `Guardar ${target} · ${part}`;
    }
    return `Separar para ${d.description ?? rule.name}, pago pelo ${source} · ${part}`;
  }

  /** O que a regra daria no mês escolhido (só do perfil simulado). */
  function amounts(rule: Rule): Map<string, number> {
    const found = sim?.rules.find((r) => r.ruleId === rule.id);
    return new Map((found?.items ?? []).map((i) => [i.destinationId, i.amountCents]));
  }

  if (rules.error) {
    return <EmptyState title="Não deu para carregar" message={`Seus dados estão salvos. ${rules.error.message}`} actions={[{ label: "Tentar de novo", onClick: rules.reload }]} />;
  }

  return (
    <div>
      <div className={styles.sectionHead}>
        <p className={styles.tileNote}>As regras calculam e propõem. Nada acontece sem você confirmar.</p>
        <Button variant="primary" onClick={() => setEditing("new")}>+ Nova regra</Button>
      </div>

      {pending.length > 0 && (
        <section className={styles.panelPad} aria-label="Propostas para confirmar">
          <h2 className={styles.panelTitle}>Propostas para confirmar</h2>
          <ul className={styles.lines}>
            {pending.map((run) => (
              <li key={run.id} className={styles.line}>
                <span className={styles.lineMain}>
                  <strong>{run.ruleName}</strong>
                  <span className={styles.rowMeta}>
                    {" "}· {run.source ? `${run.source.description} de ${dayMonth(run.source.date)}` : monthName(run.month).toLowerCase()} ·{" "}
                    {profileNames.get(run.profileId) ?? "—"}
                  </span>
                </span>
                <span className={styles.rowActions}>
                  <strong>{formatCents(run.totalCents)}</strong>
                  <Button onClick={() => setReviewing(run)} aria-label={`Ver proposta ${run.ruleName}`}>Ver proposta</Button>
                  <Button
                    onClick={() => void act(() => financeService.ignoreProposal(run.id), "Proposta ignorada", "Não foi possível ignorar")}
                    aria-label={`Ignorar proposta ${run.ruleName}`}
                  >
                    Ignorar
                  </Button>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className={styles.colsWide}>
        <div>
          {!rules.data && <SkeletonRows rows={3} label="Carregando as regras" />}
          {rules.data && list.length === 0 && (
            <div className={styles.panelPad}>
              <h2 className={styles.panelTitle}>Nenhuma regra ainda</h2>
              <p className={styles.tileNote}>Ex.: dízimo de 10% quando o salário entra; metade do que sobrar para a reserva.</p>
            </div>
          )}
          {list.map((rule) => {
            const values = amounts(rule);
            const receipt = sim?.onReceipt.find((r) => r.ruleId === rule.id);
            return (
              <section key={rule.id} className={styles.panelPad} aria-label={`Regra ${rule.name}`}>
                <div className={styles.sectionHead}>
                  <div>
                    <h2 className={styles.panelTitle}>{rule.position}º · {rule.name}</h2>
                    <p className={styles.tileNote}>{describe(rule)}</p>
                  </div>
                  <span className={styles.rowActions}>
                    <span className={rule.active ? styles.badgeOk : styles.badgeWarn}>{rule.active ? "Ativa" : "Pausada"}</span>
                    <Button
                      onClick={() => void act(() => financeService.updateRule(rule.id, { active: !rule.active }), rule.active ? "Regra pausada" : "Regra ativada", "Não foi possível mudar a regra")}
                      aria-label={`${rule.active ? "Pausar" : "Ativar"} ${rule.name}`}
                    >
                      {rule.active ? "Pausar" : "Ativar"}
                    </Button>
                    <Button onClick={() => setEditing(rule)} aria-label={`Editar regra ${rule.name}`}>Editar</Button>
                  </span>
                </div>
                <ul className={styles.lines}>
                  {rule.destinations.map((d, i) => {
                    const value = values.get(d.id ?? "") ?? (receipt && rule.destinations.length === 1 ? receipt.totalCents : undefined);
                    return (
                      <li key={d.id ?? i} className={styles.line}>
                        <span className={styles.lineMain}>{destinationLabel(rule, d)}</span>
                        {value !== undefined && <span>{formatCents(value)}</span>}
                      </li>
                    );
                  })}
                </ul>
                <p className={styles.tileNote}>
                  {rule.trigger === "month_close" ? "Sobra zero ou negativa não gera nada." : "Gera a proposta quando a entrada é baixada."}
                </p>
              </section>
            );
          })}
        </div>
        <div>
          {sim && <SimulationPanel sim={sim} profileName={profileNames.get(sim.profileId) ?? "—"} />}
          {history.length > 0 && (
            <section className={styles.panelPad} aria-label="Histórico">
              <h2 className={styles.panelTitle}>Histórico</h2>
              <ul className={styles.lines}>
                {history.slice(0, 20).map((run) => (
                  <li key={run.id} className={styles.line}>
                    <span className={styles.lineMain}>
                      {run.decidedAt ? `${dayMonth(run.decidedAt)} · ` : ""}
                      {run.ruleName} · {RUN_STATUS[run.status].toLowerCase()}
                    </span>
                    <span className={styles.rowActions}>
                      <span>{formatCents(run.totalCents)}</span>
                      {run.status === "confirmed" && run.canUndo && (
                        <Button onClick={() => void act(() => financeService.undoProposal(run.id), "Confirmação desfeita", "Não foi possível desfazer")} aria-label={`Desfazer ${run.ruleName}`}>
                          Desfazer
                        </Button>
                      )}
                      {run.status === "ignored" && (
                        <Button onClick={() => void act(() => financeService.reopenProposal(run.id), "Proposta reaberta", "Não foi possível reabrir")} aria-label={`Reabrir ${run.ruleName}`}>
                          Reabrir
                        </Button>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>

      <div className={styles.mobileLinks}>
        <button type="button" className={styles.linkButton} onClick={() => onOpen("dividas")}>Dívidas · {formatCents(owed)}</button>
        <button type="button" className={styles.linkButton} onClick={() => onOpen("planejamento")}>Planejamento e metas</button>
      </div>

      {editing && simulationProfile && (
        <RuleEditor
          rule={editing === "new" ? null : editing}
          profiles={profiles}
          accounts={accounts}
          categories={categories}
          goals={goals.data ?? []}
          debts={debts.data ?? []}
          defaultProfileId={simulationProfile}
          nextPosition={Math.max(0, ...list.map((r) => r.position)) + 1}
          simulation={sim}
          onClose={() => setEditing(null)}
          onSaved={onChanged}
        />
      )}
      {reviewing && <ProposalSheet run={reviewing} onClose={() => setReviewing(null)} onDone={onChanged} />}
    </div>
  );
}

function SimulationPanel({ sim, profileName }: { sim: Simulation; profileName: string }) {
  const id = useId();
  const lines: [string, number][] = [
    ["Recebido no mês", sim.receivedCents],
    ...sim.onReceipt.map((r): [string, number] => [r.name, -r.totalCents]),
    [`Despesas, pagas e a pagar`, -sim.expensesCents],
    ...(sim.transfersOutCents ? ([["Transferências para outro perfil", -sim.transfersOutCents]] as [string, number][]) : []),
  ];
  return (
    <section className={styles.panelPad} aria-labelledby={id}>
      <h2 id={id} className={styles.panelTitle}>
        {monthName(sim.month)} · {sim.canConfirm ? "fechamento" : "simulação"} · {profileName}
      </h2>
      <ul className={styles.lines}>
        {lines.map(([label, value], i) => (
          <li key={i} className={styles.line}>
            <span>{label}</span>
            <span>{value < 0 ? `− ${formatCents(-value)}` : formatCents(value)}</span>
          </li>
        ))}
        <li className={styles.line}>
          <strong>{sim.canConfirm ? "Sobra do mês" : "Sobra simulada"}</strong>
          <strong>{formatCents(sim.leftoverCents)}</strong>
        </li>
      </ul>
      {!sim.canConfirm && <p className={styles.tileNote}>A sobra só pode ser confirmada no fechamento do mês.</p>}
    </section>
  );
}

/** Conferir, ajustar valores e confirmar uma proposta. */
function ProposalSheet({ run, onClose, onDone }: { run: RuleRun; onClose: () => void; onDone: () => void }) {
  const { toast, toastError } = useToast();
  const uid = useId();
  const [values, setValues] = useState(() => new Map(run.items.map((i) => [i.destinationId, i.amountCents])));
  const [due, setDue] = useState("");
  const [busy, setBusy] = useState(false);
  const total = [...values.values()].reduce((s, v) => s + v, 0);

  async function confirm() {
    setBusy(true);
    try {
      const changed = run.items.some((i) => values.get(i.destinationId) !== i.amountCents);
      await financeService.confirmProposal(run.id, {
        expectedTotalCents: run.totalCents,
        ...(changed ? { items: run.items.map((i) => ({ destinationId: i.destinationId, amountCents: values.get(i.destinationId) ?? 0 })) } : {}),
        ...(due ? { dueDate: due } : {}),
      });
      toast("Proposta confirmada");
      onDone();
      onClose();
    } catch (err) {
      toastError(err, "Não foi possível confirmar");
      onDone();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={`Proposta · ${run.ruleName}`} size="sheet" onClose={onClose}>
      <form
        className={form.form}
        onSubmit={(e) => {
          e.preventDefault();
          if (total > 0) void confirm();
        }}
      >
        <p className={form.hint}>
          Base: {formatCents(run.baseCents)}
          {run.source ? ` (${run.source.description} de ${dayMonth(run.source.date)})` : ` (sobra de ${monthName(run.month).toLowerCase()})`}.
          Zero não cria aquele destino.
        </p>
        {run.items.map((item, i) => (
          <div key={item.destinationId} className={form.field}>
            <label className={form.label} htmlFor={`${uid}-${i}`}>{item.label}</label>
            <CurrencyInput
              id={`${uid}-${i}`}
              className={form.input}
              value={(values.get(item.destinationId) ?? 0) / 100}
              onChange={(v) => setValues((m) => new Map(m).set(item.destinationId, Math.round(v * 100)))}
            />
            {item.capped && <span className={form.hint}>Cortado pelo saldo da dívida ou pela base.</span>}
          </div>
        ))}
        {run.items.some((i) => i.type !== "save") && (
          <div className={form.field}>
            <label className={form.label} htmlFor={`${uid}-due`}>Vencimento da conta a pagar (padrão: fim do mês)</label>
            <input id={`${uid}-due`} type="date" className={form.input} value={due} onChange={(e) => setDue(e.target.value)} />
          </div>
        )}
        <p className={styles.notice}>Total: {formatCents(total)}. Nada sai do banco: é só registro.</p>
        {!run.canConfirm && <p className={form.hint}>Ainda não dá para confirmar esta proposta.</p>}
        <div className={form.actions}>
          <Button type="button" onClick={onClose} disabled={busy}>Cancelar</Button>
          <Button type="submit" variant="primary" disabled={busy || total <= 0 || !run.canConfirm || total > run.baseCents}>
            Confirmar
          </Button>
        </div>
      </form>
    </Modal>
  );
}
