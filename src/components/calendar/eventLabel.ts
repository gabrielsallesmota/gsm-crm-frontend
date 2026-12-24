import { timeLabel } from "../../utils/calendarGrid";
import { sourceLabel } from "../../utils/connections";
import type { CalEvent } from "../../types/event";

const TYPE_NAME: Record<CalEvent["type"], string> = {
  reuniao: "Reunião",
  retorno: "Retorno",
  visita: "Visita",
};

const DATE = new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long" });

/** Nome acessível: título, hora, origem, tipo, lead e data. */
export function eventLabel(event: CalEvent): string {
  const when = event.allDay ? "dia inteiro" : timeLabel(event.at);
  const origin = event.source && event.source !== "crm" ? sourceLabel(event.source) : "";
  return [
    event.title,
    when,
    origin,
    TYPE_NAME[event.type],
    event.leadName ? `com ${event.leadName}` : "",
    DATE.format(new Date(event.at)),
  ]
    .filter(Boolean)
    .join(", ");
}
