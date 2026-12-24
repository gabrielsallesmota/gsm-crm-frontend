import type { Lead } from "../../types/lead";
import type { PipelineStage } from "../../types/pipeline";
import { Avatar } from "../common/Avatar";
import { Badge } from "../common/Badge";
import { originOf } from "../../constants/origins";
import { brl } from "../../utils/currency";
import { nextStepInfo } from "../../utils/leadNextStep";
import styles from "./LeadRow.module.css";

/** Linha da lista de leads — etapa pelo id REAL (nome/cor do pipeline do
 * cliente) e o responsável. */
export function LeadRow({
  lead,
  stage,
  ownerName,
  onClick,
}: {
  lead: Lead;
  stage: PipelineStage | undefined;
  ownerName: string | null;
  onClick: () => void;
}) {
  const origin = originOf(lead.origin);
  const next = nextStepInfo(lead.nextCadenceStep);

  return (
    <tr
      className={styles.row}
      onClick={onClick}
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "Enter") onClick();
      }}
    >
      <td data-primary>
        <div className={styles.name}>
          <Avatar name={lead.name} bg="var(--tone-blue-bg)" color="var(--tone-blue)" size={30} />
          <div>
            <div className={styles.nameText}>{lead.name}</div>
            <div className={styles.company}>{lead.company}</div>
            {lead.phone && <div className={styles.company}>{lead.phone}</div>}
          </div>
        </div>
      </td>
      <td data-label="Etapa">
        {stage ? (
          <Badge label={stage.label} color={stage.color} bg="var(--tone-gray-bg)" />
        ) : (
          <span className={styles.company}>—</span>
        )}
      </td>
      <td data-label="Próximo passo" className={styles.next}>
        {next ? (
          <span className={next.overdue ? styles.late : undefined}>
            {next.overdue ? "Atrasado: " : ""}
            {next.text} · {next.date}
          </span>
        ) : (
          <span className={styles.company}>
            <span aria-hidden="true">—</span>
            <span className="sr-only">Nenhum passo agendado</span>
          </span>
        )}
      </td>
      <td data-label="Responsável" className={styles.company}>{ownerName ?? (lead.ownerId ? "—" : "Sem responsável")}</td>
      <td data-label="Origem">
        <span className={styles.origin} style={{ color: origin.color }}>
          {origin.icon} {origin.label}
        </span>
      </td>
      <td data-label="Valor" className={styles.value}>R$ {brl(lead.value)}</td>
      <td data-label="Probabilidade" className={styles.prob}>{lead.probability}%</td>
    </tr>
  );
}
