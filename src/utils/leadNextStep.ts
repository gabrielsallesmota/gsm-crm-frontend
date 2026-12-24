import type { NextCadenceStep } from "../types/lead";
import { formatDay } from "./datetime";

const CHANNEL_LABEL: Record<string, string> = {
  whatsapp: "WhatsApp",
  ligacao: "Ligação",
  email: "E-mail",
  instagram: "Instagram",
  outro: "Contato",
};

function localDay(now: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** Texto do próximo passo da cadência; atrasado = venceu antes de hoje (data de calendário). */
export function nextStepInfo(step: NextCadenceStep | null | undefined, now: Date = new Date()) {
  if (!step) return null;
  const channel = CHANNEL_LABEL[step.channel] ?? "Contato";
  return {
    text: step.objective?.trim() ? `${channel}: ${step.objective.trim()}` : channel,
    date: formatDay(step.dueDate),
    overdue: step.dueDate.slice(0, 10) < localDay(now),
  };
}
