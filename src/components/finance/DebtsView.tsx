import { useId, useState } from "react";
import type { FinAccount, FinCategory, FinProfile } from "../../types/finance";
import type { Debt } from "../../types/financeRules";
import { Button } from "../common/Button";
import { CurrencyInput } from "../common/CurrencyInput";
import { EmptyState } from "../common/EmptyState";
import { Modal } from "../common/Modal";
import { SkeletonRows } from "../common/Skeleton";
import { useAsyncResource } from "../../hooks/useAsyncResource";
import { useToast } from "../../hooks/useToast";
import { financeService } from "../../services/FinanceService";
import { formatCents, todayIso } from "../../utils/finance";
import { dayMonth } from "../../utils/financeMonth";
import form from "../common/Form.module.css";
import styles from "./Finance.module.css";

type Action = { debt: Debt | null; kind: "edit" | "pay" | "adjust" | "history" };

/** Dívidas: quanto falta, pagamentos, ajuste manual do saldo. Sem juros automáticos. */
export function DebtsView({
  profileId,
  version,
  profiles,
  accounts,
  categories,
  onChanged,
}: {
  profileId: string | undefined;
  version: number;
  profiles: FinProfile[];
  accounts: FinAccount[];
  categories: FinCategory[];
  onChanged: () => void;
}) {
  const [archived, setArchived] = useState(false);
  const [action, setAction] = useState<Action | null>(null);
  const debts = useAsyncResource(() => financeService.listDebts(profileId, archived), [profileId, archived, version]);
  const names = new Map(profiles.map((p) => [p.id, p.name]));
  const list = debts.data ?? [];
  const owed = list.filter((d) => !d.archived).reduce((s, d) => s + d.balanceCents, 0);

  if (debts.error) {
    return <EmptyState title="Não deu para carregar" message={`Seus dados estão salvos. ${debts.error.message}`} actions={[{ label: "Tentar de novo", onClick: debts.reload }]} />;
  }

  return (
    <div>
      <div className={styles.sectionHead}>
        <h2 className={styles.tileValueSm}>Total devido: {formatCents(owed)}</h2>
        <span className={styles.rowActions}>
          <Button onClick={() => setArchived((v) => !v)} aria-pressed={archived}>Mostrar arquivadas</Button>
          <Button variant="primary" onClick={() => setAction({ debt: null, kind: "edit" })}>+ Nova dívida</Button>
        </span>
      </div>
      {!debts.data && <SkeletonRows rows={3} label="Carregando as dívidas" />}
      {debts.data && list.length === 0 && <p className={styles.empty}>Nenhuma dívida cadastrada.</p>}
      <ul className={styles.accountGrid} aria-label="Dívidas">
        {list.map((d) => {
          const pct = Math.round(d.percentPaidBps / 100);
          const share = d.linkedRules
            .map((r) => (r.fixedCents !== null ? `recebe ${formatCents(r.fixedCents)} por ${r.name}` : `recebe ${(r.shareBps ?? 0) / 100}% de ${r.name}`))
            .join(" · ");
          return (
            <li key={d.id} className={styles.accountCard}>
              <div className={styles.accountHead}>
                <div>
                  <h3 className={styles.lineTitle}>{d.name}</h3>
                  <p className={styles.tileNote}>
                    {names.get(d.profileId) ?? "—"} · {d.dueDay ? `vence dia ${d.dueDay}` : "parcela livre"} · prioridade {d.priority}
                    {d.archived ? " · arquivada" : ""}
                  </p>
                </div>
                <div className={styles.accountBalance}>
                  <p className={styles.tileValueSm}>{formatCents(d.balanceCents)}</p>
                  <p className={styles.tileNote}>falta de {formatCents(d.originalCents)}</p>
                </div>
              </div>
              <div className={styles.track} role="img" aria-label={`${d.name}: ${pct}% quitado`}>
                <div className={styles.fill} style={{ width: `${Math.min(100, Math.max(0, pct))}%`, background: "var(--accent)" }} />
              </div>
              <p className={styles.tileNote}>
                {pct}% quitado · {share || "sem regra ligada"}
                {d.committedCents > 0 ? ` · ${formatCents(d.committedCents)} a pagar` : ""}
              </p>
              {d.notes && <p className={styles.tileNote}>{d.notes}</p>}
              <div className={styles.accountActions}>
                <Button onClick={() => setAction({ debt: d, kind: "pay" })} disabled={d.availableCents <= 0} aria-label={`Registrar pagamento de ${d.name}`}>
                  Registrar pagamento
                </Button>
                <Button onClick={() => setAction({ debt: d, kind: "adjust" })} aria-label={`Ajustar saldo de ${d.name}`}>Ajustar saldo</Button>
                <Button onClick={() => setAction({ debt: d, kind: "edit" })} aria-label={`Editar ${d.name}`}>Editar</Button>
                <Button onClick={() => setAction({ debt: d, kind: "history" })} aria-label={`Histórico de ${d.name}`}>Histórico</Button>
              </div>
            </li>
          );
        })}
      </ul>

      {action?.kind === "edit" && (
        <DebtModal debt={action.debt} profiles={profiles} profileId={profileId} onClose={() => setAction(null)} onSaved={onChanged} />
      )}
      {action?.kind === "pay" && action.debt && (
        <PaymentModal debt={action.debt} accounts={accounts} categories={categories} onClose={() => setAction(null)} onSaved={onChanged} />
      )}
      {action?.kind === "adjust" && action.debt && <AdjustModal debt={action.debt} onClose={() => setAction(null)} onSaved={onChanged} />}
      {action?.kind === "history" && action.debt && <HistoryModal debtId={action.debt.id} name={action.debt.name} onClose={() => setAction(null)} onSaved={onChanged} />}
    </div>
  );
}

/** Salvar com aviso de erro e fechamento: o padrão dos três formulários. */
function useSubmit(onSaved: () => void, onClose: () => void) {
  const { toast, toastError } = useToast();
  const [busy, setBusy] = useState(false);
  async function submit(action: () => Promise<unknown>, ok: string, fail: string) {
    setBusy(true);
    try {
      await action();
      toast(ok);
      onSaved();
      onClose();
    } catch (err) {
      toastError(err, fail);
    } finally {
      setBusy(false);
    }
  }
  return { busy, submit };
}

function DebtModal({
  debt,
  profiles,
  profileId,
  onClose,
  onSaved,
}: {
  debt: Debt | null;
  profiles: FinProfile[];
  profileId: string | undefined;
  onClose: () => void;
  onSaved: () => void;
}) {
  const uid = useId();
  const { busy, submit } = useSubmit(onSaved, onClose);
  const active = profiles.filter((p) => !p.archived);
  const [profile, setProfile] = useState(debt?.profileId ?? profileId ?? (active.find((p) => p.kind === "pf") ?? active[0])?.id ?? "");
  const [name, setName] = useState(debt?.name ?? "");
  const [original, setOriginal] = useState((debt?.originalCents ?? 0) / 100);
  const [balance, setBalance] = useState(0);
  const [priority, setPriority] = useState(debt?.priority ?? 1);
  const [dueDay, setDueDay] = useState(debt?.dueDay ? String(debt.dueDay) : "");
  const [notes, setNotes] = useState(debt?.notes ?? "");
  const day = dueDay ? Number(dueDay) : null;
  const invalid = !name.trim() || original <= 0 || (day !== null && (!Number.isInteger(day) || day < 1 || day > 31));

  function save() {
    const fields = {
      name: name.trim(),
      originalCents: Math.round(original * 100),
      priority,
      dueDay: day,
      notes: notes.trim() || null,
    };
    void submit(
      () =>
        debt
          ? financeService.updateDebt(debt.id, fields)
          : financeService.createDebt({ ...fields, profileId: profile, ...(balance > 0 ? { balanceCents: Math.round(balance * 100) } : {}) }),
      debt ? "Dívida atualizada" : "Dívida cadastrada",
      "Não foi possível salvar a dívida",
    );
  }

  return (
    <Modal title={debt ? "Editar dívida" : "Nova dívida"} size="sheet" onClose={onClose}>
      <form className={form.form} onSubmit={(e) => { e.preventDefault(); if (!invalid) save(); }}>
        {!debt && (
          <div className={form.field}>
            <label className={form.label} htmlFor={`${uid}-profile`}>Perfil</label>
            <select id={`${uid}-profile`} className={form.select} value={profile} onChange={(e) => setProfile(e.target.value)}>
              {active.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </div>
        )}
        <div className={form.field}>
          <label className={form.label} htmlFor={`${uid}-name`}>Nome</label>
          <input id={`${uid}-name`} className={form.input} value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className={form.row}>
          <div className={form.field}>
            <label className={form.label} htmlFor={`${uid}-original`}>Valor original</label>
            <CurrencyInput id={`${uid}-original`} className={form.input} value={original} onChange={setOriginal} />
          </div>
          {!debt && (
            <div className={form.field}>
              <label className={form.label} htmlFor={`${uid}-balance`}>Quanto falta (vazio = tudo)</label>
              <CurrencyInput id={`${uid}-balance`} className={form.input} value={balance} onChange={setBalance} />
            </div>
          )}
        </div>
        <div className={form.row}>
          <div className={form.field}>
            <label className={form.label} htmlFor={`${uid}-priority`}>Prioridade</label>
            <input id={`${uid}-priority`} className={form.input} type="number" min={1} max={99} value={priority} onChange={(e) => setPriority(Math.max(1, Number(e.target.value) || 1))} />
          </div>
          <div className={form.field}>
            <label className={form.label} htmlFor={`${uid}-due`}>Dia de vencimento (opcional)</label>
            <input id={`${uid}-due`} className={form.input} type="number" min={1} max={31} value={dueDay} onChange={(e) => setDueDay(e.target.value)} />
          </div>
        </div>
        <div className={form.field}>
          <label className={form.label} htmlFor={`${uid}-notes`}>Observações</label>
          <textarea id={`${uid}-notes`} className={form.textarea} rows={2} maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </div>
        <div className={styles.sheetFoot}>
          {debt && (
            <>
              <Button type="button" variant="danger" disabled={busy} onClick={() => void submit(() => financeService.deleteDebt(debt.id), "Dívida excluída — dá para restaurar em “Mais”", "Não foi possível excluir")}>
                Excluir
              </Button>
              <Button type="button" disabled={busy} onClick={() => void submit(() => financeService.updateDebt(debt.id, { archived: !debt.archived }), debt.archived ? "Dívida reativada" : "Dívida arquivada", "Não foi possível arquivar")}>
                {debt.archived ? "Desarquivar" : "Arquivar"}
              </Button>
            </>
          )}
          <Button type="submit" variant="primary" disabled={busy || invalid}>Salvar</Button>
        </div>
      </form>
    </Modal>
  );
}

function PaymentModal({
  debt,
  accounts,
  categories,
  onClose,
  onSaved,
}: {
  debt: Debt;
  accounts: FinAccount[];
  categories: FinCategory[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const uid = useId();
  const { busy, submit } = useSubmit(onSaved, onClose);
  const own = accounts.filter((a) => !a.archived && a.kind !== "cartao" && a.profileId === debt.profileId);
  const expense = categories.filter((c) => !c.archived && c.kind === "expense" && c.profileId === debt.profileId);
  const [amount, setAmount] = useState(0);
  const [date, setDate] = useState(todayIso());
  const [createEntry, setCreateEntry] = useState(true);
  const [accountId, setAccountId] = useState(own[0]?.id ?? "");
  const [categoryId, setCategoryId] = useState("");
  const cents = Math.round(amount * 100);
  const problem =
    cents > debt.availableCents
      ? `O máximo agora é ${formatCents(debt.availableCents)}.`
      : date > todayIso()
        ? "A data não pode ser no futuro."
        : null;

  return (
    <Modal title={`Registrar pagamento · ${debt.name}`} size="sheet" onClose={onClose}>
      <form
        className={form.form}
        onSubmit={(e) => {
          e.preventDefault();
          if (cents > 0 && !problem) {
            void submit(
              () =>
                financeService.payDebt(debt.id, {
                  amountCents: cents,
                  paidOn: date,
                  createEntry,
                  ...(createEntry && accountId ? { accountId } : {}),
                  ...(createEntry && categoryId ? { categoryId } : {}),
                }),
              "Pagamento registrado",
              "Não foi possível registrar o pagamento",
            );
          }
        }}
      >
        <div className={form.row}>
          <div className={form.field}>
            <label className={form.label} htmlFor={`${uid}-amount`}>Valor pago</label>
            <CurrencyInput id={`${uid}-amount`} className={form.input} value={amount} onChange={setAmount} />
          </div>
          <div className={form.field}>
            <label className={form.label} htmlFor={`${uid}-date`}>Data do pagamento</label>
            <input id={`${uid}-date`} type="date" className={form.input} value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
        </div>
        <label className={form.check}>
          <input type="checkbox" checked={createEntry} onChange={(e) => setCreateEntry(e.target.checked)} />
          Lançar como despesa paga
        </label>
        {createEntry && (
          <div className={form.row}>
            <div className={form.field}>
              <label className={form.label} htmlFor={`${uid}-acc`}>Saiu da conta</label>
              <select id={`${uid}-acc`} className={form.select} value={accountId} onChange={(e) => setAccountId(e.target.value)}>
                <option value="">Sem conta</option>
                {own.map((a) => (
                  <option key={a.id} value={a.id}>{a.name}</option>
                ))}
              </select>
            </div>
            <div className={form.field}>
              <label className={form.label} htmlFor={`${uid}-cat`}>Categoria</label>
              <select id={`${uid}-cat`} className={form.select} value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                <option value="">Escolha</option>
                {expense.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
          </div>
        )}
        {problem && <p className={form.error} role="alert">{problem}</p>}
        <div className={form.actions}>
          <Button type="button" onClick={onClose} disabled={busy}>Cancelar</Button>
          <Button type="submit" variant="primary" disabled={busy || cents <= 0 || Boolean(problem)}>Confirmar pagamento</Button>
        </div>
      </form>
    </Modal>
  );
}

function AdjustModal({ debt, onClose, onSaved }: { debt: Debt; onClose: () => void; onSaved: () => void }) {
  const uid = useId();
  const { busy, submit } = useSubmit(onSaved, onClose);
  const [balance, setBalance] = useState(debt.balanceCents / 100);
  const [reason, setReason] = useState("");
  return (
    <Modal title={`Ajustar saldo · ${debt.name}`} onClose={onClose}>
      <form
        className={form.form}
        onSubmit={(e) => {
          e.preventDefault();
          if (reason.trim()) {
            void submit(
              () => financeService.adjustDebt(debt.id, { balanceCents: Math.round(balance * 100), reason: reason.trim() }),
              "Saldo ajustado",
              "Não foi possível ajustar o saldo",
            );
          }
        }}
      >
        <div className={form.field}>
          <label className={form.label} htmlFor={`${uid}-bal`}>Saldo que falta</label>
          <CurrencyInput id={`${uid}-bal`} className={form.input} value={balance} onChange={setBalance} />
        </div>
        <div className={form.field}>
          <label className={form.label} htmlFor={`${uid}-reason`}>Motivo</label>
          <input id={`${uid}-reason`} className={form.input} value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} />
        </div>
        <div className={form.actions}>
          <Button type="button" onClick={onClose} disabled={busy}>Cancelar</Button>
          <Button type="submit" variant="primary" disabled={busy || !reason.trim()}>Ajustar</Button>
        </div>
      </form>
    </Modal>
  );
}

function HistoryModal({
  debtId,
  name,
  onClose,
  onSaved,
}: {
  debtId: string;
  name: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { toast, toastError } = useToast();
  const detail = useAsyncResource(() => financeService.getDebt(debtId), [debtId]);
  const movements = detail.data?.movements ?? [];

  async function undo(movementId: string) {
    try {
      await financeService.undoDebtPayment(debtId, movementId);
      toast("Pagamento estornado");
      detail.reload();
      onSaved();
    } catch (err) {
      toastError(err, "Não foi possível estornar");
    }
  }

  return (
    <Modal title={`Histórico · ${name}`} size="sheet" onClose={onClose}>
      {detail.error && <p className={form.error}>Não foi possível carregar o histórico.</p>}
      {!detail.data && !detail.error && <SkeletonRows rows={2} label="Carregando o histórico" />}
      {detail.data && movements.length === 0 && <p className={styles.empty}>Nenhum pagamento ou ajuste ainda.</p>}
      <ul className={styles.lines} aria-label="Movimentos da dívida">
        {movements.map((m) => (
          <li key={m.id} className={styles.line}>
            <span className={styles.lineMain}>
              {dayMonth(m.date)} · {m.kind === "payment" ? (m.paid ? "Pagamento" : "A pagar") : "Ajuste"}
              {m.reason ? ` · ${m.reason}` : ""}
            </span>
            <span className={styles.rowActions}>
              <strong>{m.amountCents < 0 ? `− ${formatCents(-m.amountCents)}` : formatCents(m.amountCents)}</strong>
              {m.kind === "payment" && (
                <Button onClick={() => void undo(m.id)} aria-label={`Estornar pagamento de ${formatCents(m.amountCents)}`}>Estornar</Button>
              )}
            </span>
          </li>
        ))}
      </ul>
    </Modal>
  );
}
