import { useId, useState } from "react";
import type { FinAccount, FinEntry } from "../../types/finance";
import { Button } from "../common/Button";
import { CurrencyInput } from "../common/CurrencyInput";
import { Modal } from "../common/Modal";
import { useToast } from "../../hooks/useToast";
import { financeService } from "../../services/FinanceService";
import { formatCents, todayIso } from "../../utils/finance";
import form from "../common/Form.module.css";

/**
 * Baixa de um lançamento: valor, data, conta e observação, tudo numa operação só (o lançamento passa
 * a valer o que foi pago).
 */
export function PaySheet({
  entry,
  accounts,
  onClose,
  onDone,
}: {
  entry: FinEntry;
  accounts: FinAccount[];
  onClose: () => void;
  onDone: () => void;
}) {
  const { toast, toastError } = useToast();
  const uid = useId();
  const income = entry.kind === "income";
  const [amount, setAmount] = useState(entry.amountCents / 100);
  // O servidor não aceita baixa antes da data do lançamento: o que é futuro nasce "agendado".
  const [date, setDate] = useState(entry.entryDate > todayIso() ? entry.entryDate : todayIso());
  const [accountId, setAccountId] = useState(entry.accountId ?? "");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const cents = Math.round(amount * 100);
  const options = accounts.filter((a) => !a.archived && a.kind !== "cartao" && a.profileId === entry.profileId);
  const account = options.find((a) => a.id === accountId);
  const problem =
    cents <= 0
      ? "O valor precisa ser maior que zero."
      : !date
        ? "Informe a data."
        : date < entry.entryDate
          ? "A baixa não pode ser antes da data do lançamento."
          : null;
  const after =
    account && account.balanceCents !== null && date <= todayIso()
      ? account.balanceCents + (income ? cents : -cents)
      : null;

  async function save() {
    setBusy(true);
    try {
      const extras = {
        ...(cents !== entry.amountCents ? { amountCents: cents } : {}),
        ...(accountId && accountId !== entry.accountId ? { accountId } : {}),
        ...(note.trim() ? { notes: [entry.notes, note.trim()].filter(Boolean).join("\n") } : {}),
      };
      if (Object.keys(extras).length > 0) await financeService.payEntry(entry.id, date, extras);
      else await financeService.payEntry(entry.id, date);
      toast(income ? "Marcado como recebido" : "Marcado como pago");
      onDone();
      onClose();
    } catch (err) {
      toastError(err, "Não foi possível dar baixa");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={`${income ? "Receber" : "Pagar"} · ${entry.description}`} size="sheet" onClose={onClose}>
      <form
        className={form.form}
        onSubmit={(e) => {
          e.preventDefault();
          if (!problem) void save();
        }}
      >
        <div className={form.row}>
          <div className={form.field}>
            <label className={form.label} htmlFor={`${uid}-amount`}>{income ? "Valor recebido" : "Valor pago"}</label>
            <CurrencyInput id={`${uid}-amount`} className={form.input} value={amount} onChange={setAmount} />
          </div>
          <div className={form.field}>
            <label className={form.label} htmlFor={`${uid}-date`}>{income ? "Data do recebimento" : "Data do pagamento"}</label>
            <input id={`${uid}-date`} className={form.input} type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
        </div>
        <div className={form.field}>
          <label className={form.label} htmlFor={`${uid}-acc`}>{income ? "Entrou na conta" : "Saiu da conta"}</label>
          <select id={`${uid}-acc`} className={form.select} value={accountId} onChange={(e) => setAccountId(e.target.value)}>
            {!entry.accountId && <option value="">Sem conta</option>}
            {options.map((a) => (
              <option key={a.id} value={a.id}>{a.name}</option>
            ))}
          </select>
        </div>
        <div className={form.field}>
          <label className={form.label} htmlFor={`${uid}-note`}>Observação</label>
          <input id={`${uid}-note`} className={form.input} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
        </div>
        <p className={form.hint}>
          {after !== null && account ? `Saldo de ${account.name} depois: ${formatCents(after)}. ` : ""}
          Dá para estornar depois, se precisar.
          {cents !== entry.amountCents ? " O lançamento passa a valer o valor informado." : ""}
        </p>
        {problem && <p className={form.error} role="alert">{problem}</p>}
        <div className={form.actions}>
          <Button type="submit" variant="primary" disabled={busy || Boolean(problem)}>
            {busy ? "Salvando…" : income ? "Confirmar recebimento" : "Confirmar pagamento"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
