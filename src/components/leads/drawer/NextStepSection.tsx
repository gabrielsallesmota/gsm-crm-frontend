import type { AsyncResourceState } from "../../../hooks/useAsyncResource";
import type { Page } from "../../../types/common";
import type { Lead } from "../../../types/lead";
import type { Task } from "../../../types/task";
import { formatDateTime, isOverdue } from "../../../utils/datetime";
import { nextStepInfo } from "../../../utils/leadNextStep";
import styles from "../LeadDrawer.module.css";

/**
 * A primeira coisa que o painel responde: o que fazer agora? Junta a tarefa pendente mais próxima
 * e o passo da cadência, o que vencer antes. Concluir/criar tarefa continua na aba "Tarefas".
 */
export function NextStepSection({
  lead,
  tasks,
  onSeeTasks,
  onCreate,
}: {
  lead: Lead;
  tasks: AsyncResourceState<Page<Task>>;
  onSeeTasks: () => void;
  onCreate?: () => void;
}) {
  const task = (tasks.data?.items ?? [])
    .filter((t) => !t.done)
    .sort((a, b) => (a.dueAt ?? "9999").localeCompare(b.dueAt ?? "9999"))[0];
  const cadence = nextStepInfo(lead.nextCadenceStep);
  const useTask =
    !!task && (!cadence || (task.dueAt ?? "9999").slice(0, 10) <= lead.nextCadenceStep!.dueDate);
  const step = useTask
    ? {
        text: `Tarefa: ${task.title}`,
        date: formatDateTime(task.dueAt),
        overdue: isOverdue(task.dueAt, task.done),
      }
    : cadence;
  const loading = tasks.loading && !tasks.data;

  return (
    <section
      className={`${styles.section} ${styles.nextAction} ${step?.overdue ? styles.nextActionLate : ""}`}
      aria-label="Próximo passo"
    >
      <h3 className={styles.nextActionLabel}>Próximo passo</h3>
      {step ? (
        <p className={styles.stepText}>
          {step.text}
          <span className={styles.stepMeta}>
            {step.overdue ? "Atrasado · " : ""}
            {step.date}
          </span>
        </p>
      ) : (
        <p className={styles.stepText}>
          {loading ? "Verificando…" : tasks.error ? "Não foi possível verificar." : "Sem próximo passo"}
        </p>
      )}
      {task ? (
        <button type="button" className={styles.linkBtn} onClick={onSeeTasks}>
          Ver tarefas
        </button>
      ) : (
        onCreate &&
        !loading && (
          <button type="button" className={styles.linkBtn} onClick={onCreate}>
            Marcar um retorno
          </button>
        )
      )}
    </section>
  );
}
