import { useId, useState } from "react";
import type { FinAccount, FinCategory, FinProfile } from "../../types/finance";
import { ACCOUNT_KIND_LABEL, TRANSFER_KIND_LABEL } from "../../types/finance";
import type { FinanceOverview } from "../../types/financeReports";
import { Button } from "../common/Button";
import { CurrencyInput } from "../common/CurrencyInput";
import { Modal } from "../common/Modal";
import { useAsyncResource } from "../../hooks/useAsyncResource";
import { useToast } from "../../hooks/useToast";
import { financeService } from "../../services/FinanceService";
import { formatCents, todayIso } from "../../utils/finance";
import { fmtDate } from "../../utils/renewal";
import { NewAccountModal } from "./AccountForms";
import { CardsView } from "./CardsView";
import { AccountEditModal } from "./EditModals";
import { TransferModal } from "./TransferForm";
import form from "../common/Form.module.css";
import styles from "./Finance.module.css";

/**
 * Contas e cartões: saldo atual (só o que já aconteceu) e previsto (+ pendências), transferências
 * entre contas (que NÃO são receita nem despesa), conciliação com o extrato e as faturas.
 */
export function AccountsView({
  accounts,
  profiles,
  profileId,
  categories,
  overview,
  version,
  onChanged,
  onViewEntries,
  onNewPurchase,
}: {
  accounts: FinAccount[];
  profiles: FinProfile[];
  profileId: string | undefined;
  categories: FinCategory[];
  overview: FinanceOverview | undefined;
  version: number;
  onChanged: () => void;
  onViewEntries: (accountId: string) => void;
  onNewPurchase: (accountId: string) => void;
}) {
  const { toast, toastError } = useToast();
  const uid = useId();
  const transfers = useAsyncResource(
    () => financeService.listTransfers(profileId ? { profileId } : {}),
    [profileId, version],
  );
  const [transferFrom, setTransferFrom] = useState<string | null>(null);
  const [adjusting, setAdjusting] = useState<FinAccount | null>(null);
  const [editing, setEditing] = useState<FinAccount | null>(null);
  const [creating, setCreating] = useState(false);
  const profileNames = new Map(profiles.map((p) => [p.id, p.name]));
  const accountNames = new Map(accounts.map((a) => [a.id, a.name]));
  const movable = accounts.filter((a) => !a.archived && a.kind !== "cartao");
  const visible = movable.filter((a) => !profileId || a.profileId === profileId);
  const total = visible.reduce((sum, a) => sum + (a.balanceCents ?? 0), 0);

  async function remove(id: string) {
    try {
      await financeService.deleteTransfer(id);
      toast("Transferência removida — os saldos voltaram ao que eram");
      onChanged();
    } catch (err) {
      toastError(err, "Não foi possível remover a transferência");
    }
  }

  return (
    <div>
      <div className={styles.sectionHead}>
        <div>
          <p className={styles.tileNote}>Total nas contas</p>
          <p className={styles.bigValue}>{formatCents(total)}</p>
          {overview && overview.positions.cardDebtCents > 0 && (
            <p className={styles.tileNote}>
              Dívida de cartões {formatCents(overview.positions.cardDebtCents)} · posição líquida{" "}
              {formatCents(overview.positions.netCents)}
            </p>
          )}
        </div>
        <span className={styles.rowActions}>
          <Button onClick={() => setTransferFrom("")} disabled={movable.length < 2}>+ Transferência</Button>
          <Button onClick={() => setCreating(true)}>+ Conta ou cartão</Button>
        </span>
      </div>

      {visible.length === 0 ? (
        <p className={styles.empty}>Nenhuma conta ainda. Contas separam o que é da empresa e o que é pessoal.</p>
      ) : (
        <ul className={styles.accountGrid} aria-label="Saldos das contas">
          {visible.map((a) => (
            <li key={a.id} className={styles.accountCard}>
              <div className={styles.accountHead}>
                <div>
                  <h2 className={styles.lineTitle}>{a.name}</h2>
                  <p className={styles.tileNote}>
                    {a.kind === "conta" ? "Conta corrente" : ACCOUNT_KIND_LABEL[a.kind]}
                    {!profileId ? ` · ${profileNames.get(a.profileId) ?? "—"}` : ""}
                    {a.institution ? ` · ${a.institution}` : ""}
                    {a.lastReconciledOn ? ` · conciliada em ${fmtDate(a.lastReconciledOn)}` : ""}
                  </p>
                </div>
                <div className={styles.accountBalance}>
                  <p className={`${styles.tileValueSm} ${(a.balanceCents ?? 0) < 0 ? styles.negative : ""}`}>
                    {formatCents(a.balanceCents ?? 0)}
                  </p>
                  <p className={styles.tileNote}>previsto {formatCents(a.projectedCents ?? 0)}</p>
                </div>
              </div>
              <div className={styles.accountActions}>
                <Button onClick={() => onViewEntries(a.id)} aria-label={`Ver lançamentos de ${a.name}`}>Ver lançamentos</Button>
                <Button onClick={() => setTransferFrom(a.id)} disabled={movable.length < 2} aria-label={`Transferir de ${a.name}`}>Transferir</Button>
                <Button onClick={() => setAdjusting(a)} aria-label={`Conciliar ou ajustar ${a.name}`}>Conciliar</Button>
                <Button onClick={() => setEditing(a)} aria-label={`Editar ${a.name}`}>Editar</Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <CardsView
        profileId={profileId}
        version={version}
        categories={categories}
        accounts={accounts}
        profiles={profiles}
        onChanged={onChanged}
        onNewPurchase={onNewPurchase}
      />

      <section className={styles.panelPad} aria-labelledby={`${uid}-transfers`}>
        <h2 id={`${uid}-transfers`} className={styles.panelTitle}>Transferências</h2>
        <p className={styles.tileNote}>Mover dinheiro entre contas não é receita nem despesa: não entra nos resultados.</p>
        {transfers.error ? (
          <p className={styles.empty}>Não foi possível carregar as transferências.</p>
        ) : !transfers.data ? (
          <p className={styles.empty}>Carregando…</p>
        ) : transfers.data.length === 0 ? (
          <p className={styles.empty}>Nenhuma transferência.</p>
        ) : (
          <ul className={styles.lines} aria-label="Transferências">
            {transfers.data.map((t) => (
              <li key={t.id} className={styles.line}>
                <span className={styles.lineMain}>
                  {t.description}
                  <span className={styles.rowMeta}>
                    {" "}· {TRANSFER_KIND_LABEL[t.kind]} · {accountNames.get(t.fromAccountId) ?? "—"} →{" "}
                    {accountNames.get(t.toAccountId) ?? "—"} · {fmtDate(t.transferDate)}
                  </span>
                </span>
                <span className={styles.rowActions}>
                  <strong>{formatCents(t.amountCents)}</strong>
                  <Button onClick={() => void remove(t.id)} aria-label={`Excluir transferência ${t.description}`}>Excluir</Button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {transferFrom !== null && (
        <TransferModal
          accounts={movable}
          profiles={profiles}
          fromId={transferFrom || undefined}
          onClose={() => setTransferFrom(null)}
          onSaved={onChanged}
        />
      )}
      {adjusting && <ReconcileModal account={adjusting} onClose={() => setAdjusting(null)} onSaved={onChanged} />}
      {editing && <AccountEditModal account={editing} onClose={() => setEditing(null)} onSaved={onChanged} />}
      {creating && (
        <NewAccountModal
          profiles={profiles}
          accounts={accounts}
          defaultProfileId={profileId}
          onClose={() => setCreating(false)}
          onSaved={onChanged}
        />
      )}
    </div>
  );
}
/** Informa o saldo do extrato: o sistema mostra a diferença e, se quiser, ajusta com motivo. */
function ReconcileModal({
  account,
  onClose,
  onSaved,
}: {
  account: FinAccount;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { toast, toastError } = useToast();
  const uid = useId();
  const [date, setDate] = useState(todayIso());
  const [statement, setStatement] = useState((account.balanceCents ?? 0) / 100);
  const [difference, setDifference] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  async function check(adjust: boolean) {
    setBusy(true);
    try {
      const result = await financeService.reconcile(account.id, {
        on: date,
        statementBalanceCents: Math.round(statement * 100),
        adjust,
      });
      setDifference(result.differenceCents);
      if (result.reconciled) {
        toast(adjust && result.differenceCents !== 0 ? "Ajuste registrado — conta conciliada" : "Conta conciliada");
        onSaved();
        onClose();
      }
    } catch (err) {
      toastError(err, "Não foi possível conciliar");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={`Conciliar ${account.name}`} subtitle="Compare com o saldo do extrato do banco." onClose={onClose}>
      <div className={form.form}>
        <div className={form.row}>
          <div className={form.field}>
            <label className={form.label} htmlFor={`${uid}-date`}>Data do extrato</label>
            <input id={`${uid}-date`} className={form.input} type="date" value={date} onChange={(e) => { setDate(e.target.value); setDifference(null); }} />
          </div>
          <div className={form.field}>
            <label className={form.label} htmlFor={`${uid}-bal`}>Saldo no extrato</label>
            <CurrencyInput id={`${uid}-bal`} className={form.input} value={statement} onChange={(v) => { setStatement(v); setDifference(null); }} />
          </div>
        </div>
        {difference !== null && difference !== 0 && (
          <p className={form.error} role="alert">
            O sistema está {formatCents(Math.abs(difference))} {difference > 0 ? "abaixo" : "acima"} do extrato. Revise os
            lançamentos ou registre um ajuste de saldo (fica no histórico, com motivo).
          </p>
        )}
        <div className={form.actions}>
          <Button onClick={onClose} disabled={busy}>Cancelar</Button>
          <Button onClick={() => void check(false)} disabled={busy}>Conferir</Button>
          {difference !== null && difference !== 0 && (
            <Button variant="primary" onClick={() => void check(true)} disabled={busy}>
              Ajustar saldo
            </Button>
          )}
        </div>
      </div>
    </Modal>
  );
}
