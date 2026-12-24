import { SourceBadge } from "../connections/SourceBadge";
import type { AgendaDay } from "../../utils/agenda";
import type { CalEvent } from "../../types/event";
import { eventLabel } from "./eventLabel";
import styles from "../../pages/AgendaPage.module.css";

const TYPE_LABEL: Record<string, { label: string; color: string }> = {
  reuniao: { label: "Reunião", color: "var(--tone-purple)" },
  retorno: { label: "Retorno", color: "var(--tone-blue)" },
  visita: { label: "Visita", color: "var(--tone-green)" },
};

/** Compromissos agrupados por dia: a visão "Lista" e a forma das grades em tela estreita. */
export function AgendaDayList({
  days,
  onOpen,
  onEdit,
  onDelete,
  onPickDay,
}: {
  days: AgendaDay[];
  onOpen: (event: CalEvent) => void;
  onEdit: (event: CalEvent) => void;
  onDelete: (event: CalEvent) => void;
  onPickDay?: (day: Date) => void;
}) {
  return days.map((group) => (
    <div key={group.key} className={styles.dayBlock}>
      <div className={styles.dayHeader}>
        <span className={styles.dayLabel}>{group.label}</span>
        <span className={styles.dayDate}>{group.date}</span>
        {onPickDay && group.events[0] && (
          <button
            type="button"
            className={styles.dayOpen}
            onClick={() => onPickDay(new Date(group.events[0]!.at))}
            aria-label={`Abrir o dia ${group.date}`}
          >
            Abrir o dia
          </button>
        )}
      </div>
      {group.events.map((event) => {
        const type = TYPE_LABEL[event.type] ?? TYPE_LABEL.reuniao;
        return (
          <div key={event.id} className={styles.eventRow}>
            <span className={styles.eventTime}>
              {event.allDay
                ? "Dia todo"
                : new Date(event.at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}
            </span>
            <div className={styles.eventInfo}>
              <button
                type="button"
                className={`${styles.eventTitle} ${styles.titleBtn}`}
                onClick={() => onOpen(event)}
                aria-label={eventLabel(event)}
              >
                {event.title}
              </button>
              <div className={styles.eventLead}>
                {event.leadName ?? "Pessoal"}{" "}
                <SourceBadge source={event.source} url={event.externalUrl} readOnly={event.readOnly} />
              </div>
            </div>
            <span className={styles.eventType} style={{ color: type?.color }}>
              {type?.label}
            </span>
            {!event.readOnly && (
              <>
                <button
                  type="button"
                  className={styles.deleteBtn}
                  onClick={() => onEdit(event)}
                  aria-label={`Editar compromisso: ${event.title}`}
                  title="Editar"
                >
                  <span className={styles.glyph} aria-hidden="true">✎</span>
                  <span className={styles.btnText}>Editar</span>
                </button>
                <button
                  type="button"
                  className={styles.deleteBtn}
                  onClick={() => onDelete(event)}
                  aria-label={`Excluir compromisso: ${event.title}`}
                  title="Excluir"
                >
                  <span className={styles.glyph} aria-hidden="true">✕</span>
                  <span className={styles.btnText}>Excluir</span>
                </button>
              </>
            )}
          </div>
        );
      })}
    </div>
  ));
}
