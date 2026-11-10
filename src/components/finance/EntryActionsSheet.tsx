import { useId, useState } from "react";
import type { EntryKind } from "../../types/finance";
import { formatCents, todayIso } from "../../utils/finance";
import { Button } from "../common/Button";
import { Modal } from "../common/Modal";
import form from "../common/Form.module.css";
import styles from "./Finance.module.css";

/**
 * Ações de um lançamento ao tocar na linha (painel e lista de lançamentos). No celular a coluna de
 * botões da tabela fica fora da tela; aqui tudo aparece empilhado, com a baixa em primeiro lugar.
 * Ações sem handler não aparecem.
 */
export function EntryActionsSheet({
  description,
  meta,
  kind,
  amountCents,
  paid,
  onPay,
  onUnpay,
  onOpenInvoice,
  onEdit,
  onDelete,
  onOpenEntries,
  onClose,
}: {
  description: string;
  meta: string;
  kind: EntryKind;
  amountCents: number;
  paid: boolean;
  /** Baixa com a data escolhida ("YYYY-MM-DD"). Ausente = sem baixa aqui (ex.: lançamento de fatura). */
  onPay?: ((paidAt: string) => Promise<void>) | undefined;
  onUnpay?: (() => Promise<void>) | undefined;
  onOpenInvoice?: (() => void) | undefined;
  onEdit?: (() => void) | undefined;
  onDelete?: (() => void) | undefined;
  onOpenEntries?: (() => void) | undefined;
  onClose: () => void;
}) {
  const uid = useId();
  const [paidAt, setPaidAt] = useState(todayIso());
  const [busy, setBusy] = useState(false);
  const verb = kind === "income" ? "recebido" : "pago";

  async function run(action: () => Promise<void>) {
    setBusy(true);
    try {
      await action();
      onClose();
    } catch {
      // O handler já avisou o erro; o painel continua aberto para tentar de novo.
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={description} subtitle={`${meta} · ${formatCents(amountCents)}`} onClose={() => (busy ? undefined : onClose())}>
      <div className={styles.sheetActions}>
        {!paid && onPay && (
          <form
            className={styles.sheetPay}
            onSubmit={(e) => {
              e.preventDefault();
              if (paidAt) void run(() => onPay(paidAt));
            }}
          >
            <div className={form.field}>
              <label className={form.label} htmlFor={`${uid}-paid`}>
                Data em que foi {verb}
              </label>
              <input
                id={`${uid}-paid`}
                className={form.input}
                type="date"
                value={paidAt}
                onChange={(e) => setPaidAt(e.target.value)}
                required
              />
            </div>
            <Button type="submit" variant="primary" disabled={busy || !paidAt}>
              Marcar como {verb}
            </Button>
          </form>
        )}
        {paid && onUnpay && (
          <Button onClick={() => void run(onUnpay)} disabled={busy}>
            Estornar baixa (voltar para pendente)
          </Button>
        )}
        {onOpenInvoice && (
          <Button onClick={onOpenInvoice} disabled={busy}>
            Ver fatura do cartão
          </Button>
        )}
        {onEdit && (
          <Button onClick={onEdit} disabled={busy}>
            Editar
          </Button>
        )}
        {onOpenEntries && (
          <Button onClick={onOpenEntries} disabled={busy}>
            Ver em Lançamentos
          </Button>
        )}
        {onDelete && (
          <Button variant="danger" onClick={onDelete} disabled={busy}>
            Excluir
          </Button>
        )}
        <Button onClick={onClose} disabled={busy}>
          Fechar
        </Button>
      </div>
    </Modal>
  );
}
