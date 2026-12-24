import { useEffect, useState } from "react";
import { leadsService } from "../services/LeadsService";
import { useDebouncedValue } from "./useDebouncedValue";

/**
 * Lead que já usa o telefone digitado (só aviso). `""` = nada a consultar. Falha da consulta é
 * silenciosa: um backend sem o endpoint não pode atrapalhar o cadastro.
 */
export function useDuplicatePhone(phone: string): { leadId: string; name: string } | null {
  const debounced = useDebouncedValue(phone.replace(/\D/g, ""), 400);
  const [found, setFound] = useState<{ phone: string; leadId: string; name: string } | null>(null);
  useEffect(() => {
    if (!debounced) return;
    let active = true;
    void (async () => {
      try {
        const result = await leadsService.findDuplicatePhone(debounced);
        if (active && result.leadId) {
          setFound({ phone: debounced, leadId: result.leadId, name: result.name ?? "sem nome" });
        }
      } catch {
        // aviso opcional
      }
    })();
    return () => {
      active = false;
    };
  }, [debounced]);
  // Resposta antiga nunca aparece para um telefone diferente do que está no campo.
  return found && found.phone === phone.replace(/\D/g, "") ? found : null;
}
