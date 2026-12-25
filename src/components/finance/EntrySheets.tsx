import { useState } from "react";
import type { FinAccount, FinCategory, FinEntry, FinProfile } from "../../types/finance";
import { Button } from "../common/Button";
import { Modal } from "../common/Modal";
import { useToast } from "../../hooks/useToast";
import { financeService } from "../../services/FinanceService";
import { EntryFormModal } from "./EntryFormModal";
import { PaySheet } from "./PaySheet";
import form from "../common/Form.module.css";

type Step = "edit" | "pay" | "delete" | "duplicate";

/** Tudo o que se faz com um lançamento: editar, baixar ou estornar, duplicar e excluir. */
export function EntrySheets({
  entry,
  start = "edit",
  categories,
  accounts,
  profiles,
  onClose,
  onChanged,
}: {
  entry: FinEntry;
  start?: Step;
  categories: FinCategory[];
  accounts: FinAccount[];
  profiles: FinProfile[];
  onClose: () => void;
  onChanged: () => void;
}) {
  const { toast, toastError } = useToast();
  const [step, setStep] = useState<Step>(start);
  const [busy, setBusy] = useState(false);

  async function unpay() {
    try {
      await financeService.unpayEntry(entry.id);
      toast("Baixa estornada");
      onChanged();
      onClose();
    } catch (err) {
      toastError(err, "Não foi possível estornar a baixa");
    }
  }

  async function remove(series: boolean) {
    setBusy(true);
    try {
      const count = await financeService.deleteEntry(entry.id, series);
      toast(count > 1 ? `${count} lançamentos removidos` : "Lançamento removido");
      onChanged();
      onClose();
    } catch (err) {
      toastError(err, "Não foi possível remover o lançamento");
    } finally {
      setBusy(false);
    }
  }

  if (step === "pay") {
    return <PaySheet entry={entry} accounts={accounts} onClose={onClose} onDone={onChanged} />;
  }

  if (step === "delete") {
    return (
      <Modal title="Excluir lançamento?" onClose={() => (busy ? undefined : onClose())}>
        <p className={form.hint}>
          {entry.recurrenceId
            ? `"${entry.description}" faz parte de uma série${entry.isFixed ? " fixa" : " mensal"}. Você pode excluir só este lançamento ou este e os próximos que ainda não foram pagos${entry.isFixed ? " — é assim que se encerra um lançamento fixo" : ""}.`
            : `"${entry.description}" vai para a lixeira (dá para restaurar em “Mais”).`}
        </p>
        <div className={form.actions}>
          <Button onClick={onClose} disabled={busy}>Cancelar</Button>
          <Button variant="danger" onClick={() => void remove(false)} disabled={busy}>
            {entry.recurrenceId ? "Só este" : "Excluir"}
          </Button>
          {entry.recurrenceId && (
            <Button variant="danger" onClick={() => void remove(true)} disabled={busy}>
              Este e os próximos
            </Button>
          )}
        </div>
      </Modal>
    );
  }

  const duplicating = step === "duplicate";
  return (
    <EntryFormModal
      key={step}
      entry={duplicating ? null : entry}
      template={duplicating ? entry : undefined}
      categories={categories}
      accounts={accounts}
      profiles={profiles}
      onClose={onClose}
      onSaved={onChanged}
      // Lançamento de fatura não tem baixa própria: quem paga é a fatura.
      onPay={entry.invoiceRef ? undefined : () => setStep("pay")}
      onUnpay={entry.invoiceRef ? undefined : () => void unpay()}
      onDelete={() => setStep("delete")}
      onDuplicate={() => setStep("duplicate")}
    />
  );
}
