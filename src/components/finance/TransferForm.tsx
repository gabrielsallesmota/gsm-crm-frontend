import { useId, useState } from "react";
import type { FinAccount, FinProfile, TransferKind } from "../../types/finance";
import { TRANSFER_KIND_LABEL } from "../../types/finance";
import { Button } from "../common/Button";
import { CurrencyInput } from "../common/CurrencyInput";
import { Modal } from "../common/Modal";
import { useToast } from "../../hooks/useToast";
import { financeService } from "../../services/FinanceService";
import { todayIso } from "../../utils/finance";
import form from "../common/Form.module.css";

/** Transferência entre contas (não é receita nem despesa). Usada no "+ Lançar" e nas Contas. */
export function TransferFields({
  accounts,
  profiles,
  fromId,
  onClose,
  onSaved,
}: {
  /** Contas que podem movimentar dinheiro (sem cartão, sem arquivadas). */
  accounts: FinAccount[];
  profiles: FinProfile[];
  /** Conta de origem já escolhida (botão "Transferir" de uma conta). */
  fromId?: string | undefined;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { toast, toastError } = useToast();
  const uid = useId();
  const [kind, setKind] = useState<TransferKind>("common");
  const [from, setFrom] = useState(fromId ?? accounts[0]?.id ?? "");
  const [to, setTo] = useState(accounts.find((a) => a.id !== (fromId ?? accounts[0]?.id))?.id ?? "");
  const [amount, setAmount] = useState(0);
  const [date, setDate] = useState(todayIso());
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);
  const names = new Map(profiles.map((p) => [p.id, p.name]));
  const label = (a: FinAccount) => `${a.name} (${names.get(a.profileId) ?? "—"})`;
  const invalid = !from || !to || from === to || amount <= 0 || !description.trim();

  async function save() {
    setBusy(true);
    try {
      await financeService.createTransfer({
        kind,
        fromAccountId: from,
        toAccountId: to,
        amountCents: Math.round(amount * 100),
        transferDate: date,
        description: description.trim(),
      });
      toast("Transferência registrada");
      onSaved();
      onClose();
    } catch (err) {
      toastError(err, "Não foi possível transferir");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={form.form}>
      <div className={form.field}>
        <label className={form.label} htmlFor={`${uid}-kind`}>Tipo</label>
        <select id={`${uid}-kind`} className={form.select} value={kind} onChange={(e) => setKind(e.target.value as TransferKind)}>
          {(Object.keys(TRANSFER_KIND_LABEL) as TransferKind[]).map((k) => (
            <option key={k} value={k}>{TRANSFER_KIND_LABEL[k]}</option>
          ))}
        </select>
      </div>
      <div className={form.row}>
        <div className={form.field}>
          <label className={form.label} htmlFor={`${uid}-from`}>De</label>
          <select id={`${uid}-from`} className={form.select} value={from} onChange={(e) => setFrom(e.target.value)}>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>{label(a)}</option>
            ))}
          </select>
        </div>
        <div className={form.field}>
          <label className={form.label} htmlFor={`${uid}-to`}>Para</label>
          <select id={`${uid}-to`} className={form.select} value={to} onChange={(e) => setTo(e.target.value)}>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>{label(a)}</option>
            ))}
          </select>
        </div>
      </div>
      <div className={form.row}>
        <div className={form.field}>
          <label className={form.label} htmlFor={`${uid}-amount`}>Valor</label>
          <CurrencyInput id={`${uid}-amount`} className={form.input} value={amount} onChange={setAmount} />
        </div>
        <div className={form.field}>
          <label className={form.label} htmlFor={`${uid}-date`}>Data</label>
          <input id={`${uid}-date`} className={form.input} type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </div>
      </div>
      <div className={form.field}>
        <label className={form.label} htmlFor={`${uid}-desc`}>Descrição</label>
        <input id={`${uid}-desc`} className={form.input} maxLength={200} value={description} onChange={(e) => setDescription(e.target.value)} />
      </div>
      <div className={form.actions}>
        <Button onClick={onClose} disabled={busy}>Cancelar</Button>
        <Button variant="primary" onClick={() => void save()} disabled={busy || invalid}>
          {busy ? "Salvando…" : "Transferir"}
        </Button>
      </div>
    </div>
  );
}

export function TransferModal(props: Parameters<typeof TransferFields>[0]) {
  return (
    <Modal title="Nova transferência" size="sheet" onClose={props.onClose}>
      <TransferFields {...props} />
    </Modal>
  );
}
