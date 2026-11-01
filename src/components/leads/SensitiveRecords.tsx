import { useState } from "react";
import { Button } from "../common/Button";
import { useAsyncResource } from "../../hooks/useAsyncResource";
import { useToast } from "../../hooks/useToast";
import { automationPlatformService } from "../../services/AutomationPlatformService";
import { formatDateTime } from "../../utils/datetime";
import type { SensitiveRecord } from "../../types/automationPlatform";
import styles from "./LeadDrawer.module.css";

/**
 * Dados protegidos do lead (cofre do CRM): CPF coletado pelo componente seguro do chatbot.
 * Todos veem MASCARADO; "Mostrar" revela por alguns segundos e fica registrado na auditoria
 * (quem viu e quando). Anonimizar é do admin (pedido do titular). Nada aparece se o lead não
 * tiver registro.
 */
export function SensitiveRecords({
  leadId,
  canAnonymize,
  readOnly,
}: {
  leadId: string;
  canAnonymize: boolean;
  readOnly: boolean;
}) {
  const records = useAsyncResource(() => automationPlatformService.listSensitive(leadId), [leadId]);
  if (!records.data || records.data.length === 0) return null;
  return (
    <section className={styles.section} aria-labelledby={`sensitive-${leadId}`}>
      <h3 id={`sensitive-${leadId}`} className={styles.sectionTitle}>
        Dados protegidos
      </h3>
      <ul className={styles.sensitiveList}>
        {records.data.map((r) => (
          <SensitiveRow
            key={`${r.id}:${r.anonymized_at ?? ""}`}
            record={r}
            canAnonymize={canAnonymize}
            readOnly={readOnly}
            onChanged={records.reload}
          />
        ))}
      </ul>
    </section>
  );
}

const PURPOSES: Record<string, string> = {
  insurance_renewal: "Renovação de seguro",
};

function SensitiveRow({
  record,
  canAnonymize,
  readOnly,
  onChanged,
}: {
  record: SensitiveRecord;
  canAnonymize: boolean;
  readOnly: boolean;
  onChanged: () => void;
}) {
  const { toast, toastError } = useToast();
  const [value, setValue] = useState<string | null>(null);
  const available = record.anonymized_at === null;

  async function reveal() {
    try {
      const result = await automationPlatformService.revealSensitive(record.id);
      setValue(formatCpf(result.value));
      // Some sozinho: o número não fica na tela.
      window.setTimeout(() => setValue(null), 20_000);
    } catch (err) {
      toastError(err, "Não foi possível mostrar o dado.");
    }
  }

  async function anonymize() {
    if (!window.confirm("Apagar este CPF definitivamente? Fica só o registro da coleta.")) return;
    try {
      await automationPlatformService.anonymizeSensitive(record.id);
      toast("Dado anonimizado.");
      onChanged();
    } catch (err) {
      toastError(err, "Não foi possível anonimizar.");
    }
  }

  return (
    <li className={styles.sensitiveRow}>
      <span>
        <strong>CPF</strong> <span className={styles.sensitiveValue}>{value ?? record.masked}</span>
      </span>
      <span className={styles.sensitiveMeta}>
        {PURPOSES[record.purpose] ?? record.purpose} · autorizado em{" "}
        {formatDateTime(record.consent_at)} ·{" "}
        {available ? `apagado em ${formatDateTime(record.retention_until)}` : "anonimizado"}
      </span>
      {available && !readOnly && (
        <span className={styles.sensitiveActions}>
          {value === null && (
            <Button variant="ghost" onClick={() => void reveal()}>
              Mostrar
            </Button>
          )}
          {canAnonymize && (
            <Button variant="ghost" onClick={() => void anonymize()}>
              Anonimizar
            </Button>
          )}
        </span>
      )}
    </li>
  );
}

function formatCpf(digits: string): string {
  return digits.length === 11
    ? `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9)}`
    : digits;
}
