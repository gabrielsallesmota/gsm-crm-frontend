import { useState } from "react";
import { Link } from "react-router-dom";
import { can } from "../../auth/permissions";
import { ROUTES } from "../../constants/routes";
import { useAsyncResource } from "../../hooks/useAsyncResource";
import { useAuth } from "../../hooks/useAuth";
import { useTaskActions } from "../../hooks/useTaskActions";
import { useToast } from "../../hooks/useToast";
import { calendarService } from "../../services/CalendarService";
import { tasksService } from "../../services/TasksService";
import type { Task } from "../../types/task";
import { startOfDay } from "../../utils/calendarGrid";
import { formatDateTime } from "../../utils/datetime";
import { Badge } from "../common/Badge";
import { Button } from "../common/Button";
import { SkeletonRows } from "../common/Skeleton";
import styles from "./TodayPanel.module.css";

const LIMIT = 5;

const clock = (iso: string) =>
  new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });

/**
 * "Para fazer agora": tarefas atrasadas e de hoje (mesmo recorte padrão da tela de Tarefas) e os
 * compromissos de hoje. Usa os serviços que Tarefas e Agenda já usam; o backend continua decidindo
 * o que cada papel enxerga.
 */
export function TodayPanel({ onTasksChanged }: { onTasksChanged: () => void }) {
  const { user, currentTenantId } = useAuth();
  const assignee = can(user, "leads.viewAll") ? undefined : user?.id;
  const { data, error, reload } = useAsyncResource(async () => {
    const from = startOfDay(new Date());
    const to = new Date(from.getFullYear(), from.getMonth(), from.getDate() + 1);
    const query = { page: 1, pageSize: LIMIT, ...(assignee ? { assigneeUserId: assignee } : {}) };
    const [overdue, today, events] = await Promise.all([
      tasksService.list({ ...query, scope: "overdue" }),
      tasksService.list({ ...query, scope: "today" }),
      calendarService.listEvents({ from: from.toISOString(), to: to.toISOString() }),
    ]);
    return { overdue, today, events: [...events].sort((a, b) => a.at.localeCompare(b.at)) };
  }, [currentTenantId, assignee]);
  const { setDone } = useTaskActions();
  const { toast, toastError } = useToast();
  const [busyId, setBusyId] = useState<string | null>(null);

  function refresh() {
    reload();
    onTasksChanged();
  }

  async function undo(task: Task) {
    try {
      await setDone(task.id, false);
      toast("Tarefa reaberta");
      refresh();
    } catch (err) {
      toastError(err, "Não foi possível reabrir a tarefa.");
    }
  }

  async function complete(task: Task) {
    setBusyId(task.id);
    try {
      await setDone(task.id, true);
      toast("Tarefa concluída", "success", { label: "Desfazer", run: () => void undo(task) });
      refresh();
    } catch (err) {
      toastError(err, "Não foi possível atualizar a tarefa.");
    } finally {
      setBusyId(null);
    }
  }

  const tasks = data
    ? [
        ...data.overdue.items.map((task) => ({ task, late: true })),
        ...data.today.items
          .filter((t) => !data.overdue.items.some((o) => o.id === t.id))
          .map((task) => ({ task, late: false })),
      ]
    : [];
  const hidden = data
    ? data.overdue.total - data.overdue.items.length + (data.today.total - data.today.items.length)
    : 0;

  return (
    <section className={styles.card} aria-labelledby="dash-today">
      <div className={styles.head}>
        <h2 id="dash-today" className={styles.title}>
          Para fazer agora
        </h2>
        <span className={styles.links}>
          <Link to={ROUTES.tarefas}>Ver todas as tarefas</Link>
          <Link to={ROUTES.agenda}>Abrir agenda</Link>
        </span>
      </div>

      {error && (
        <div className={styles.error} role="alert">
          Não foi possível carregar o que há para hoje. {error.message}
          <Button onClick={reload}>Tentar de novo</Button>
        </div>
      )}
      {!data && !error && <SkeletonRows rows={2} label="Carregando o que há para hoje" />}

      {data && tasks.length === 0 && data.events.length === 0 && (
        <p className={styles.empty}>
          Nada pendente para hoje. Quando houver uma tarefa ou um compromisso, ele aparece aqui.
        </p>
      )}

      {tasks.length > 0 && (
        <ul className={styles.list} aria-label="Tarefas atrasadas e de hoje">
          {tasks.map(({ task, late }) => (
            <li key={task.id} className={styles.item}>
              <div className={styles.info}>
                {task.leadId ? (
                  <Link className={styles.name} to={ROUTES.leadDetail(task.leadId)}>
                    {task.title}
                  </Link>
                ) : (
                  <span className={styles.name}>{task.title}</span>
                )}
                <span className={styles.meta}>
                  <Badge
                    label={late ? "Atrasada" : "Hoje"}
                    color={late ? "var(--tone-red-text)" : "var(--tone-amber-text)"}
                    bg={late ? "var(--tone-red-bg)" : "var(--tone-amber-bg)"}
                  />
                  {task.dueAt && !task.dueDateOnly && (
                    <span>{late ? formatDateTime(task.dueAt) : clock(task.dueAt)}</span>
                  )}
                  {task.leadName && <span>{task.leadName}</span>}
                </span>
              </div>
              {!task.readOnly && (
                <Button
                  onClick={() => void complete(task)}
                  disabled={busyId === task.id}
                  aria-label={`Concluir tarefa: ${task.title}`}
                >
                  Concluir
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {hidden > 0 && (
        <p className={styles.more}>
          <Link to={ROUTES.tarefas}>Mais {hidden} em Tarefas</Link>
        </p>
      )}

      {data && data.events.length > 0 && (
        <>
          <h3 className={styles.subtitle}>Hoje na agenda</h3>
          <ul className={styles.list} aria-label="Compromissos de hoje">
            {data.events.map((event) => (
              <li key={event.id} className={styles.item}>
                <span className={styles.time}>{event.allDay ? "Dia todo" : clock(event.at)}</span>
                <div className={styles.info}>
                  <Link className={styles.name} to={ROUTES.agenda}>
                    {event.title}
                  </Link>
                  {event.leadName && <span className={styles.meta}>{event.leadName}</span>}
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
