import { useId, useState } from "react";
import type { CardOverview, FinAccount, InvoiceSummary } from "../../types/finance";
import { Button } from "../common/Button";
import { CurrencyInput } from "../common/CurrencyInput";
import { Modal } from "../common/Modal";
import { useToast } from "../../hooks/useToast";
import { financeService } from "../../services/FinanceService";
import { formatCents, monthTitle, todayIso } from "../../utils/finance";
import form from "../common/Form.module.css";

/** Pagamento total ou parcial da fatura: escolhe a conta pagadora, o valor e a data. */
export function InvoicePaySheet({
  card,
  invoice,
  accounts,
  partial = false,
  onClose,
  onPaid,
}: {
  /** "Pagar parte": o valor começa vazio. */
  partial?: boolean;
  card: CardOverview;
  invoice: InvoiceSummary;
  accounts: FinAccount[];
  onClose: () => void;
  onPaid: () => void;
}) {
  const { toast, toastError } = useToast();
  const uid = useId();
  const payers = accounts.filter(
    (a) => a.kind !== "cartao" && !a.archived && a.profileId === card.account.profileId,
  );
  const [picked, setPayerId] = useState<string | undefined>(card.account.payerAccountId ?? undefined);
  const payerId = picked ?? payers[0]?.id ?? "";
  const [amount, setAmount] = useState(partial ? 0 : invoice.remaining / 100);
  const [date, setDate] = useState(todayIso());
  const [busy, setBusy] = useState(false);
  const cents = Math.round(amount * 100);
  const invalid = !payerId || cents <= 0 || cents > invoice.remaining;

  async function save() {
    setBusy(true);
    try {
      await financeService.payInvoice(card.account.id, invoice.ref, {
        payerAccountId: payerId,
        amountCents: cents,
        paidAt: date,
      });
      toast(cents === invoice.remaining ? "Fatura paga" : "Pagamento parcial registrado");
      onPaid();
      onClose();
    } catch (err) {
      toastError(err, "Não foi possível pagar a fatura");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title="Pagar a fatura?" size="sheet" onClose={onClose}>
      <div className={form.form}>
        <p className={form.hint}>
          {card.account.name}, fatura de {monthTitle(invoice.ref)}: faltam {formatCents(invoice.remaining)}. O valor
          sai da conta pagadora e isso não cria uma despesa nova — as compras já contam no dia em que foram feitas.
        </p>
        <div className={form.field}>
          <label className={form.label} htmlFor={`${uid}-payer`}>Conta pagadora</label>
          <select id={`${uid}-payer`} className={form.select} value={payerId} onChange={(e) => setPayerId(e.target.value)}>
            {payers.length === 0 && <option value="">Nenhuma conta do mesmo perfil</option>}
            {payers.map((a) => (
              <option key={a.id} value={a.id}>{a.name}</option>
            ))}
          </select>
        </div>
        <div className={form.row}>
          <div className={form.field}>
            <label className={form.label} htmlFor={`${uid}-amount`}>Valor a pagar</label>
            <CurrencyInput id={`${uid}-amount`} className={form.input} value={amount} onChange={setAmount} />
          </div>
          <div className={form.field}>
            <label className={form.label} htmlFor={`${uid}-date`}>Data do pagamento</label>
            <input id={`${uid}-date`} className={form.input} type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
        </div>
        {cents > invoice.remaining && (
          <p className={form.error} role="alert">O pagamento não pode passar do que falta na fatura.</p>
        )}
        <div className={form.actions}>
          <Button onClick={onClose} disabled={busy}>Cancelar</Button>
          <Button variant="primary" onClick={() => void save()} disabled={busy || invalid}>
            {busy ? "Pagando…" : "Pagar fatura"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
