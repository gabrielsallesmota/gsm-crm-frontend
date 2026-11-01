import { useMemo } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";
import { usePageTitle } from "../hooks/usePageTitle";
import { useAutomationRules } from "../hooks/useAutomations";
import { useEditableResource } from "../hooks/useNotifications";
import { useAsyncResource } from "../hooks/useAsyncResource";
import { can } from "../auth/permissions";
import { hasFeature } from "../auth/features";
import { ROUTES } from "../constants/routes";
import { notificationsService } from "../services/NotificationsService";
import {
  NotificationRuleCard,
  type NotificationRuleId,
} from "../components/automations/NotificationRuleCard";
import { RuleCard } from "../components/automations/RuleCard";
import { ResourceGate } from "../components/notifications/ResourceGate";
import type { AutomationKey, AutomationRule } from "../types/automations";
import type { NotificationSettings } from "../types/notifications";
import notify from "../components/notifications/Notifications.module.css";
import styles from "../components/integrations/Integrations.module.css";
import local from "../components/automations/Automations.module.css";

/**
 * Configurações → Automações comerciais. As sete automações padronizadas — novo lead, follow-up
 * pendente, lead sem responsável, lead parado e os resumos diário/semanal/mensal — mais as duas
 * que criam tarefas (follow-up automático e renovação). SOMENTE LEITURA: quem liga, desliga e
 * ajusta prazos é a GSM, pela Plataforma (o backend não tem rota de escrita para o cliente).
 * Nenhuma regra fala com o cliente final, e tarefas/compromissos não geram aviso individual:
 * vão consolidados nos resumos.
 */
export function AutomationsPage() {
  const { user } = useAuth();
  usePageTitle("Automações comerciais");
  const rulesState = useAutomationRules();
  const rules = useEditableResource(rulesState);
  const canReadNotifications = hasFeature(user, "notifications") && can(user, "notifications.view");
  const settingsState = useAsyncResource<NotificationSettings | null>(
    () => (canReadNotifications ? notificationsService.getSettings() : Promise.resolve(null)),
    [canReadNotifications],
  );
  const settings = useEditableResource(settingsState);

  const byKey = useMemo(() => {
    const map = new Map<AutomationKey, AutomationRule>();
    for (const rule of rules.value ?? []) map.set(rule.key, rule);
    return map;
  }, [rules.value]);

  function ruleCard(key: AutomationKey) {
    const rule = byKey.get(key);
    if (!rule) return null;
    return (
      <RuleCard
        key={`${key}-${rules.epoch}`}
        rule={rule}
        onSaved={() => undefined}
        onReload={rulesState.reload}
      />
    );
  }

  function notificationCard(id: NotificationRuleId) {
    return (
      <NotificationRuleCard
        key={`${id}-${settings.epoch}`}
        id={id}
        settings={settings.value}
        onSaved={settings.setValue}
        onReload={settingsState.reload}
      />
    );
  }

  return (
    <div>
      <header className={styles.header}>
        <h1 className={styles.title}>Automações comerciais</h1>
        <p className={styles.subtitle}>
          O que está ligado para a sua empresa e com quais prazos. Nenhuma delas envia mensagem para
          o cliente: criam tarefas internas ou avisam a equipe.
        </p>
        <p className={styles.subtitle}>
          Os serviços sob medida (chatbot, avisos e relatórios) ficam em{" "}
          <Link to={ROUTES.servicosContratados}>Serviços contratados</Link>.
        </p>
      </header>
      <p className={`${notify.notice} ${notify.info}`}>
        As automações são configuradas pela GSM. Para ligar, desligar ou mudar um prazo, fale com a
        GSM.
      </p>
      <ResourceGate
        state={rulesState}
        value={rules.value}
        demoMessage="As automações usam a API real e não funcionam no modo demonstração."
      >
        {() => (
          <ul className={local.list} aria-label="Automações">
            {notificationCard("new_lead")}
            {ruleCard("follow_up_due")}
            {ruleCard("unassigned_lead")}
            {ruleCard("stalled_opportunity")}
            {notificationCard("daily_digest")}
            {notificationCard("weekly_report")}
            {notificationCard("monthly_report")}
            {ruleCard("follow_up")}
            {hasFeature(user, "clients") && ruleCard("renewal")}
          </ul>
        )}
      </ResourceGate>
    </div>
  );
}
