import { useState } from "react";
import type { EntryFilter } from "../../types/finance";
import { Button } from "../common/Button";
import { Modal } from "../common/Modal";
import { useToast } from "../../hooks/useToast";
import { financeService } from "../../services/FinanceService";
import form from "../common/Form.module.css";

/** Exportar dados exige confirmar a senha (token curto, não fica guardado). */
export function ExportCsvModal({
  filter,
  onClose,
}: {
  filter: Pick<EntryFilter, "profileId" | "kind" | "dateFrom" | "dateTo">;
  onClose: () => void;
}) {
  const { toastError } = useToast();
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  async function exportCsv() {
    setBusy(true);
    try {
      const token = await financeService.reauth(password);
      const blob = await financeService.exportCsv(filter, token);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "financeiro.csv";
      a.click();
      URL.revokeObjectURL(url);
      onClose();
    } catch (err) {
      toastError(err, "Não foi possível exportar");
    } finally {
      setPassword("");
      setBusy(false);
    }
  }

  return (
    <Modal
      title="Exportar CSV"
      subtitle="Confirme sua senha para exportar seus dados financeiros."
      onClose={() => (busy ? undefined : onClose())}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void exportCsv();
        }}
      >
        <div className={form.field}>
          <label className={form.label} htmlFor="fin-export-pwd">Senha</label>
          <input
            id="fin-export-pwd"
            className={form.input}
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            autoFocus
          />
        </div>
        <div className={form.actions}>
          <Button type="button" onClick={onClose} disabled={busy}>Cancelar</Button>
          <Button type="submit" variant="primary" disabled={busy || password === ""}>Exportar</Button>
        </div>
      </form>
    </Modal>
  );
}
