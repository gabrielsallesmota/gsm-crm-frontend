import { useEffect, useId, useRef, useState } from "react";
import type { BudgetLine, FinAccount, FinGoal, FinProfile, FinRecurrence, Frequency, GoalKind } from "../../types/finance";
import { Button } from "../common/Button";
import { ConfirmDialog } from "../common/ConfirmDialog";
import { CurrencyInput } from "../common/CurrencyInput";
import { EmptyState } from "../common/EmptyState";
import { Modal } from "../common/Modal";
import { SkeletonRows } from "../common/Skeleton";
import { useAsyncResource } from "../../hooks/useAsyncResource";
import { useFinanceBudgets, useFinanceGoals, useFinanceRecurrences } from "../../hooks/useFinance";
import { useToast } from "../../hooks/useToast";
import { financeService } from "../../services/FinanceService";
import { barRatio, budgetTone, formatCents, shiftMonth } from "../../utils/finance";
import { dayMonth, monthName } from "../../utils/financeMonth";
import { fmtDate } from "../../utils/renewal";
import { ValueModal } from "./ValueModal";
import form from "../common/Form.module.css";
import styles from "./Finance.module.css";

const FREQUENCY_LABEL: Record<Frequency, string> = {
  weekly: "Toda semana",
  biweekly: "A cada 15 dias",
  monthly: "Todo mês",
  yearly: "Todo ano",
};

/** Recarrega quando algo muda em outra parte da tela (não na primeira montagem). */
function useReloadOn(version: number, reload: () => void) {
  const seen = useRef(version);
  useEffect(() => {
    if (seen.current === version) return;
    seen.current = version;
    reload();
  });
}

/**
 * Planejamento: orçamento do mês por categoria (copiar o anterior, sobra opcional), metas e reserva,
 * recorrências (aprovar e encerrar) e a projeção de caixa dos próximos 90 dias.
 */
export function PlanningView({
  profiles,
  profileId,
  accounts,
  month,
  version,
  onChanged,
}: {
  profiles: FinProfile[];
  /** Perfil escolhido no topo; no consolidado o orçamento pede para escolher um. */
  profileId: string | undefined;
  accounts: FinAccount[];
  month: string;
  version: number;
  onChanged: () => void;
}) {
  const active = profiles.filter((p) => !p.archived);
  const [picked, setPicked] = useState<string | undefined>(undefined);
  const budgetProfile = profileId ?? picked ?? active[0]?.id;

  return (
    <div>
      {!profileId && active.length > 1 && (
        <label className={styles.inlineLabel}>
          Perfil dos orçamentos e metas
          <select className={styles.control} value={budgetProfile ?? ""} onChange={(e) => setPicked(e.target.value)}>
            {active.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
        </label>
      )}
      <div className={styles.cols}>
        <div>
          <BudgetsSection profileId={budgetProfile} month={month} version={version} onChanged={onChanged} />
          <ProjectionSection profileId={profileId} version={version} />
        </div>
        <div>
          <GoalsSection profiles={profiles} profileId={budgetProfile} accounts={accounts} version={version} onChanged={onChanged} />
          <RecurrencesSection profiles={profiles} profileId={profileId} month={month} version={version} onChanged={onChanged} />
        </div>
      </div>
    </div>
  );
}

// --- orçamentos -------------------------------------------------------------------------------

function BudgetsSection({
  profileId,
  month,
  version,
  onChanged,
}: {
  profileId: string | undefined;
  month: string;
  version: number;
  onChanged: () => void;
}) {
  const { toast, toastError } = useToast();
  const uid = useId();
  const budgets = useFinanceBudgets(profileId, month);
  const [editing, setEditing] = useState<BudgetLine | "new" | null>(null);
  useReloadOn(version, budgets.reload);

  async function copyPrevious() {
    if (!profileId) return;
    try {
      const copied = await financeService.copyBudgets(profileId, shiftMonth(month, -1), month);
      toast(
        copied === 0
          ? "Nada para copiar: o mês anterior não tem valores definidos (ou este mês já tem)"
          : `${copied} ${copied === 1 ? "orçamento copiado" : "orçamentos copiados"} do mês anterior`,
      );
      budgets.reload();
      onChanged();
    } catch (err) {
      toastError(err, "Não foi possível copiar o mês anterior");
    }
  }

  const lines = budgets.data ?? [];
  const budgeted = lines.filter((l) => l.budgetCents !== null);
  const without = lines.filter((l) => l.budgetCents === null);

  function line(l: BudgetLine) {
    const tone = budgetTone(l.usedRatio);
    const pct = l.usedRatio === null ? null : Math.round(l.usedRatio * 100);
    const color = tone === "over" ? "var(--tone-red)" : tone === "warn" ? "var(--tone-amber)" : "var(--accent)";
    return (
      <li key={l.categoryId} className={styles.budgetItem}>
        <div className={styles.budgetHead}>
          <strong>
            <span className={styles.dot} style={{ background: l.color }} aria-hidden="true" />
            {l.name}
          </strong>
          <span className={styles.rowActions}>
            <span className={styles.rowMeta}>
              {l.budgetCents === null ? "sem limite" : `limite ${formatCents(l.budgetCents)}`}
              {l.source === "default" ? " (padrão)" : ""}
            </span>
            {pct !== null && <strong className={tone === "over" ? styles.budgetOver : undefined}>{pct}%</strong>}
            <Button onClick={() => setEditing(l)} aria-label={`Editar orçamento de ${l.name}`}>Editar</Button>
          </span>
        </div>
        {pct !== null && (
          <div className={styles.track} role="img" aria-label={`${l.name}: ${pct}% usado`}>
            <div className={styles.fill} style={{ width: `${barRatio(l.spentCents, l.availableCents ?? 1) * 100}%`, background: color }} />
          </div>
        )}
        <p className={styles.tileNote}>
          gasto {formatCents(l.spentCents)}
          {l.remainingCents === null
            ? ""
            : l.remainingCents < 0
              ? ` · estourou ${formatCents(-l.remainingCents)}`
              : ` · restam ${formatCents(l.remainingCents)}`}
          {l.carryCents > 0 ? ` · +${formatCents(l.carryCents)} da sobra` : ""}
          {l.rollover ? " · sobra passa adiante" : ""}
        </p>
      </li>
    );
  }

  return (
    <section className={styles.panelPad} aria-labelledby={`${uid}-bud`}>
      <h2 id={`${uid}-bud`} className={styles.panelTitle}>Orçamento de {monthName(month).toLowerCase()}</h2>
      <div className={styles.rowActions} style={{ justifyContent: "flex-start" }}>
        <Button onClick={() => void copyPrevious()} disabled={!profileId}>Copiar do mês anterior</Button>
        <Button onClick={() => setEditing("new")} disabled={without.length === 0}>+ Orçamento</Button>
      </div>
      {budgets.error && (
        <EmptyState title="Não foi possível carregar os orçamentos" message={budgets.error.message} actions={[{ label: "Tentar de novo", onClick: budgets.reload }]} />
      )}
      {!budgets.error && !budgets.data && <SkeletonRows rows={3} label="Carregando os orçamentos" />}
      {budgets.data && lines.length === 0 && <p className={styles.empty}>Este perfil não tem categorias de despesa.</p>}
      {budgeted.length > 0 && <ul className={styles.lines} aria-label="Orçamentos do mês">{budgeted.map(line)}</ul>}
      {without.length > 0 && (
        <details className={styles.more}>
          <summary>Sem orçamento ({without.length})</summary>
          <ul className={styles.lines}>{without.map(line)}</ul>
        </details>
      )}
      {editing && (
        <BudgetModal
          line={editing === "new" ? null : editing}
          options={without}
          month={month}
          onClose={() => setEditing(null)}
          onSaved={() => {
            budgets.reload();
            onChanged();
          }}
        />
      )}
    </section>
  );
}

function BudgetModal({
  line,
  options,
  month,
  onClose,
  onSaved,
}: {
  line: BudgetLine | null;
  options: BudgetLine[];
  month: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { toastError } = useToast();
  const uid = useId();
  const [categoryId, setCategoryId] = useState(line?.categoryId ?? options[0]?.categoryId ?? "");
  const [value, setValue] = useState((line?.budgetCents ?? 0) / 100);
  const [busy, setBusy] = useState(false);

  async function save(cents: number | null) {
    setBusy(true);
    try {
      await financeService.setBudget(categoryId, month, cents);
      onSaved();
      onClose();
    } catch (err) {
      toastError(err, "Não foi possível salvar o orçamento");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={line ? `Orçamento de ${line.name}` : "Novo orçamento"} onClose={onClose}>
      <form
        className={form.form}
        onSubmit={(e) => {
          e.preventDefault();
          if (categoryId && value > 0) void save(Math.round(value * 100));
        }}
      >
        {!line && (
          <div className={form.field}>
            <label className={form.label} htmlFor={`${uid}-cat`}>Categoria</label>
            <select id={`${uid}-cat`} className={form.select} value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
              {options.map((o) => (
                <option key={o.categoryId} value={o.categoryId}>{o.name}</option>
              ))}
            </select>
          </div>
        )}
        <div className={form.field}>
          <label className={form.label} htmlFor={`${uid}-value`}>Valor do mês</label>
          <CurrencyInput id={`${uid}-value`} className={form.input} value={value} onChange={setValue} />
        </div>
        <p className={form.hint}>
          Vale só para este mês e vence o padrão da categoria. A sobra passa adiante só nas categorias com essa opção ligada.
        </p>
        <div className={form.actions}>
          {line?.source === "month" && (
            <Button type="button" onClick={() => void save(null)} disabled={busy}>Voltar ao padrão</Button>
          )}
          <Button type="button" onClick={onClose} disabled={busy}>Cancelar</Button>
          <Button type="submit" variant="primary" disabled={busy || !categoryId || value <= 0}>Salvar</Button>
        </div>
      </form>
    </Modal>
  );
}

// --- metas e reserva de emergência ------------------------------------------------------------

function GoalsSection({
  profiles,
  profileId,
  accounts,
  version,
  onChanged,
}: {
  profiles: FinProfile[];
  profileId: string | undefined;
  accounts: FinAccount[];
  version: number;
  onChanged: () => void;
}) {
  const { toast, toastError } = useToast();
  const uid = useId();
  const goals = useFinanceGoals(profileId);
  const [creating, setCreating] = useState(false);
  const [moving, setMoving] = useState<{ goal: FinGoal; sign: 1 | -1 } | null>(null);
  const profileName = profiles.find((p) => p.id === profileId)?.name;
  useReloadOn(version, goals.reload);

  async function contribute(goal: FinGoal, sign: 1 | -1, value: number | null) {
    if (value === null || value <= 0) return;
    try {
      await financeService.contributeGoal(goal.id, sign * Math.round(value * 100));
      goals.reload();
      onChanged();
    } catch (err) {
      toastError(err, "Não foi possível atualizar a meta");
    }
  }

  async function archive(goal: FinGoal) {
    try {
      await financeService.updateGoal(goal.id, { archived: true });
      toast("Meta arquivada");
      goals.reload();
    } catch (err) {
      toastError(err, "Não foi possível arquivar a meta");
    }
  }

  const items = goals.data ?? [];
  return (
    <section className={styles.panelPad} aria-labelledby={`${uid}-goals`}>
      <h2 id={`${uid}-goals`} className={styles.panelTitle}>Metas{profileName ? ` · ${profileName}` : ""}</h2>
      {goals.error && (
        <EmptyState title="Não foi possível carregar as metas" message={goals.error.message} actions={[{ label: "Tentar de novo", onClick: goals.reload }]} />
      )}
      {goals.data && items.length === 0 && <p className={styles.empty}>Nenhuma meta ainda.</p>}
      {items.length > 0 && (
        <ul className={styles.lines} aria-label="Metas">
          {items.map((g) => (
            <li key={g.id} className={styles.budgetItem}>
              <div className={styles.budgetHead}>
                <strong>{g.name}</strong>
                {g.progress !== null && <strong>{Math.round(g.progress * 100)}%</strong>}
              </div>
              <div className={styles.track} role="img" aria-label={`${g.name}: ${Math.round((g.progress ?? 0) * 100)}% da meta`}>
                <div className={styles.fill} style={{ width: `${Math.min(1, g.progress ?? 0) * 100}%`, background: "var(--accent)" }} />
              </div>
              <p className={styles.tileNote}>
                {formatCents(g.savedCents)} de {formatCents(g.effectiveTargetCents)}
                {g.kind === "emergency" && g.monthsCovered !== null
                  ? ` · cobre ${g.monthsCovered.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} de ${g.targetMonths} meses de despesa`
                  : ""}
                {g.accountId ? " · acompanha o saldo da conta" : ""}
              </p>
              <div className={styles.rowActions} style={{ justifyContent: "flex-start" }}>
                {!g.accountId && (
                  <>
                    <Button onClick={() => setMoving({ goal: g, sign: 1 })} aria-label={`Aportar em ${g.name}`}>Aportar</Button>
                    <Button onClick={() => setMoving({ goal: g, sign: -1 })} aria-label={`Retirar de ${g.name}`}>Retirar</Button>
                  </>
                )}
                <Button onClick={() => void archive(g)} aria-label={`Arquivar ${g.name}`}>Arquivar</Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <Button onClick={() => setCreating(true)} disabled={!profileId}>+ Nova meta</Button>
      <p className={styles.tileNote}>A reserva de emergência usa a média de despesa dos últimos 3 meses completos do perfil.</p>
      {creating && profileId && (
        <GoalModal
          profileId={profileId}
          accounts={accounts.filter((a) => a.kind !== "cartao" && !a.archived && a.profileId === profileId)}
          onClose={() => setCreating(false)}
          onSaved={() => {
            goals.reload();
            onChanged();
          }}
        />
      )}
      {moving && (
        <ValueModal
          title={moving.sign > 0 ? "Guardar na meta" : "Retirar da meta"}
          label={`${moving.sign > 0 ? "Quanto guardar" : "Quanto retirar"} em “${moving.goal.name}” (R$)`}
          initial="100"
          min={0.01}
          confirmLabel={moving.sign > 0 ? "Guardar" : "Retirar"}
          onConfirm={(v) => contribute(moving.goal, moving.sign, v)}
          onClose={() => setMoving(null)}
        />
      )}
    </section>
  );
}

function GoalModal({
  profileId,
  accounts,
  onClose,
  onSaved,
}: {
  profileId: string;
  accounts: FinAccount[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const { toast, toastError } = useToast();
  const uid = useId();
  const [name, setName] = useState("");
  const [kind, setKind] = useState<GoalKind>("goal");
  const [target, setTarget] = useState(0);
  const [months, setMonths] = useState(6);
  const [accountId, setAccountId] = useState("");
  const [busy, setBusy] = useState(false);
  const invalid = !name.trim() || (kind === "goal" && target <= 0);

  async function create() {
    setBusy(true);
    try {
      await financeService.createGoal({
        profileId,
        name: name.trim(),
        kind,
        ...(kind === "goal" ? { targetCents: Math.round(target * 100) } : { targetMonths: months }),
        ...(accountId ? { accountId } : {}),
      });
      toast(kind === "goal" ? "Meta criada" : "Reserva de emergência criada");
      onSaved();
      onClose();
    } catch (err) {
      toastError(err, "Não foi possível criar a meta");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title="Nova meta" onClose={onClose}>
      <form
        className={form.form}
        onSubmit={(e) => {
          e.preventDefault();
          if (!invalid) void create();
        }}
      >
        <div className={form.field}>
          <label className={form.label} htmlFor={`${uid}-name`}>Nome</label>
          <input id={`${uid}-name`} className={form.input} value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className={form.field}>
          <label className={form.label} htmlFor={`${uid}-kind`}>Tipo</label>
          <select id={`${uid}-kind`} className={form.select} value={kind} onChange={(e) => setKind(e.target.value as GoalKind)}>
            <option value="goal">Meta (valor-alvo)</option>
            <option value="emergency">Reserva de emergência (meses de despesa)</option>
          </select>
        </div>
        {kind === "goal" ? (
          <div className={form.field}>
            <label className={form.label} htmlFor={`${uid}-target`}>Valor-alvo</label>
            <CurrencyInput id={`${uid}-target`} className={form.input} value={target} onChange={setTarget} />
          </div>
        ) : (
          <div className={form.field}>
            <label className={form.label} htmlFor={`${uid}-months`}>Meses de despesa</label>
            <input id={`${uid}-months`} className={form.input} type="number" min={1} max={60} value={months} onChange={(e) => setMonths(Math.min(60, Math.max(1, Number(e.target.value) || 1)))} />
          </div>
        )}
        <div className={form.field}>
          <label className={form.label} htmlFor={`${uid}-acc`}>Conta vinculada</label>
          <select id={`${uid}-acc`} className={form.select} value={accountId} onChange={(e) => setAccountId(e.target.value)}>
            <option value="">Guardar manualmente</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>{a.name}</option>
            ))}
          </select>
        </div>
        <div className={form.actions}>
          <Button type="button" onClick={onClose} disabled={busy}>Cancelar</Button>
          <Button type="submit" variant="primary" disabled={busy || invalid}>Adicionar meta</Button>
        </div>
      </form>
    </Modal>
  );
}

// --- recorrências -----------------------------------------------------------------------------

function RecurrencesSection({
  profiles,
  profileId,
  month,
  version,
  onChanged,
}: {
  profiles: FinProfile[];
  profileId: string | undefined;
  month: string;
  version: number;
  onChanged: () => void;
}) {
  const { toast, toastError } = useToast();
  const uid = useId();
  const recurrences = useFinanceRecurrences();
  const [ending, setEnding] = useState<FinRecurrence | null>(null);
  const [busy, setBusy] = useState(false);
  const names = new Map(profiles.map((p) => [p.id, p.name]));
  const items = (recurrences.data ?? []).filter((r) => !profileId || r.profileId === profileId);
  const queue = useAsyncResource(
    () => financeService.listEntries({ unconfirmed: true, ...(profileId ? { profileId } : {}), pageSize: 100 }),
    [profileId, version, recurrences.data],
  );
  const waiting = queue.data?.items ?? [];
  useReloadOn(version, recurrences.reload);

  async function approve(ids: string[]) {
    setBusy(true);
    try {
      for (const id of ids) await financeService.confirmEntry(id);
      toast(ids.length === 1 ? "Ocorrência aprovada" : `${ids.length} ocorrências aprovadas`);
    } catch (err) {
      toastError(err, "Não foi possível aprovar");
    } finally {
      setBusy(false);
      recurrences.reload();
      onChanged();
    }
  }

  async function end(): Promise<boolean> {
    if (!ending) return false;
    try {
      await financeService.endRecurrence(ending.id);
      toast("Recorrência encerrada — as futuras sem pagamento foram para a lixeira");
      recurrences.reload();
      onChanged();
      return true;
    } catch (err) {
      toastError(err, "Não foi possível encerrar");
      return false;
    }
  }

  return (
    <>
      {waiting.length > 0 && (
        <section className={styles.panelPad} aria-label="Recorrências para aprovar">
          <h2 className={styles.panelTitle}>Recorrências para aprovar ({monthName(shiftMonth(month, 1)).toLowerCase()} e antes)</h2>
          <ul className={styles.lines} aria-label="Aguardando aprovação">
            {waiting.map((e) => (
              <li key={e.id} className={styles.line}>
                <span className={styles.lineMain}>
                  <strong>{e.description}</strong>
                  <span className={styles.rowMeta}> · {dayMonth(e.dueDate ?? e.entryDate)} · {names.get(e.profileId) ?? "—"}</span>
                </span>
                <span className={styles.rowActions}>
                  <span>{formatCents(e.amountCents)}</span>
                  <Button onClick={() => void approve([e.id])} disabled={busy} aria-label={`Aprovar ${e.description} de ${fmtDate(e.entryDate)}`}>
                    Aprovar
                  </Button>
                </span>
              </li>
            ))}
          </ul>
          <Button variant="primary" onClick={() => void approve(waiting.map((e) => e.id))} disabled={busy}>
            Aprovar as {waiting.length}
          </Button>
          <p className={styles.tileNote}>Aprovar confirma o lançamento; não dá baixa (pagar é outro passo).</p>
        </section>
      )}
      <section className={styles.panelPad} aria-labelledby={`${uid}-rec`}>
        <h2 id={`${uid}-rec`} className={styles.panelTitle}>Recorrências</h2>
        {recurrences.error && (
          <EmptyState title="Não foi possível carregar as recorrências" message={recurrences.error.message} actions={[{ label: "Tentar de novo", onClick: recurrences.reload }]} />
        )}
        {!recurrences.error && !recurrences.data && <SkeletonRows rows={2} label="Carregando as recorrências" />}
        {recurrences.data && items.length === 0 && (
          <p className={styles.empty}>Nenhuma recorrência. Crie um lançamento com “Recorrente” para aluguel, assinaturas, salário…</p>
        )}
        {items.length > 0 && (
          <ul className={styles.lines} aria-label="Recorrências ativas">
            {items.map((r) => (
              <li key={r.id} className={styles.line}>
                <span className={styles.lineMain}>
                  <strong>{r.description}</strong>
                  <span className={styles.rowMeta}>
                    {" "}· {r.kind === "income" ? "Receita" : "Despesa"} · {FREQUENCY_LABEL[r.frequency]} ·{" "}
                    {r.mode === "manual" ? "com aprovação" : "automática"} · {names.get(r.profileId) ?? "—"}
                    {r.nextDate ? ` · próxima ${fmtDate(r.nextDate)}` : ""}
                    {r.endDate ? ` · até ${fmtDate(r.endDate)}` : " · sem fim"}
                    {r.pendingApprovals > 0 ? ` · ${r.pendingApprovals} aguardando aprovação` : ""}
                  </span>
                </span>
                <span className={styles.rowActions}>
                  <span>{formatCents(r.amountCents)}</span>
                  <Button onClick={() => setEnding(r)} aria-label={`Encerrar recorrência ${r.description}`}>Encerrar</Button>
                </span>
              </li>
            ))}
          </ul>
        )}
        {ending && (
          <ConfirmDialog
            title="Encerrar a recorrência?"
            message={`“${ending.description}” não gera mais ocorrências. As futuras ainda sem pagamento vão para a lixeira; o que já foi pago continua.`}
            confirmLabel="Encerrar"
            onConfirm={end}
            onClose={() => setEnding(null)}
          />
        )}
      </section>
    </>
  );
}

// --- projeção ---------------------------------------------------------------------------------

function ProjectionSection({ profileId, version }: { profileId: string | undefined; version: number }) {
  const projection = useAsyncResource(() => financeService.projection(profileId, 90), [profileId, version]);
  const data = projection.data?.profiles ? projection.data : null;
  return (
    <section className={styles.panelPad} aria-label="Projeção de caixa">
      <h2 className={styles.panelTitle}>Projeção de caixa · 90 dias</h2>
      {projection.error && <p className={styles.empty}>Não foi possível calcular a projeção.</p>}
      {!projection.error && !data && <SkeletonRows rows={2} label="Calculando a projeção" />}
      {data?.profiles.map((p) => (
        <div key={p.profileId}>
          <h3 className={styles.lineTitle}>{p.name}</h3>
          <p className={styles.tileNote}>
            Hoje {formatCents(p.startBalanceCents)} · em {fmtDate(data.endDate)}{" "}
            <strong>{formatCents(p.endBalanceCents)}</strong>
            {p.minBalanceDate ? ` · menor saldo ${formatCents(p.minBalanceCents)} em ${fmtDate(p.minBalanceDate)}` : ""}
          </p>
          {p.minBalanceCents < 0 && <p className={styles.budgetOver}>O saldo fica negativo no período.</p>}
          <ul className={styles.lines}>
            {p.months.map((m) => (
              <li key={m.month} className={styles.line}>
                <span>{monthName(m.month)}</span>
                <span className={styles.rowMeta}>
                  + {formatCents(m.inCents)} · − {formatCents(m.outCents)} · saldo {formatCents(m.endBalanceCents)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ))}
      <p className={styles.tileNote}>Saldo de hoje, mais pendências, recorrências e faturas. Perfis não se somam.</p>
    </section>
  );
}
