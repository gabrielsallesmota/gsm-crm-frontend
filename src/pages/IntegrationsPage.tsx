import { useState } from "react";
import { useAuth } from "../hooks/useAuth";
import { usePageTitle } from "../hooks/usePageTitle";
import { useScrollActiveTab } from "../hooks/useScrollActiveTab";
import { HelpTip } from "../components/common/HelpTip";
import { EmptyState } from "../components/common/EmptyState";
import { hasFeature } from "../auth/features";
import { isImpersonating, isReadOnlySupport } from "../auth/impersonation";
import { ApiCredentialsTab } from "../components/integrations/ApiCredentialsTab";
import { WebhooksTab } from "../components/integrations/WebhooksTab";
import { InstagramTab } from "../components/integrations/InstagramTab";
import { WhatsappTab } from "../components/integrations/WhatsappTab";
import { MessagingSettingsTab } from "../components/integrations/MessagingSettingsTab";
import styles from "../components/integrations/Integrations.module.css";

type Tab = "api" | "webhooks" | "whatsapp" | "instagram" | "conversas";
const TABS: Tab[] = ["api", "webhooks", "whatsapp", "instagram", "conversas"];

/**
 * Configurações → Integrações (Etapa 3) — só Admin do tenant (rota
 * `integrations.manage`). Cada aba só aparece se a funcionalidade estiver
 * contratada (`api` / `webhooks`); o backend recusa com 403 de qualquer
 * jeito. Segredos nunca são exibidos depois da criação/rotação.
 */
export function IntegrationsPage() {
  const { user } = useAuth();
  const apiEnabled = hasFeature(user, "api");
  const webhooksEnabled = hasFeature(user, "webhooks");
  const instagramEnabled = hasFeature(user, "instagram");
  const whatsappEnabled = hasFeature(user, "whatsapp");
  // `?aba=instagram` (volta do login do Instagram) / `?aba=whatsapp` abre direto na aba
  const pedida = new URLSearchParams(window.location.search).get("aba") as Tab | null;
  const [tab, setTab] = useState<Tab>(pedida && TABS.includes(pedida) ? pedida : "api");
  const supporting = isImpersonating(user);
  const readOnly = isReadOnlySupport(user?.impersonation);
  usePageTitle("Integrações");

  const available: { id: Tab; label: string }[] = [
    ...(apiEnabled ? [{ id: "api" as const, label: "API" }] : []),
    ...(webhooksEnabled ? [{ id: "webhooks" as const, label: "Webhooks" }] : []),
    ...(whatsappEnabled ? [{ id: "whatsapp" as const, label: "WhatsApp" }] : []),
    ...(instagramEnabled ? [{ id: "instagram" as const, label: "Instagram" }] : []),
    ...(whatsappEnabled || instagramEnabled ? [{ id: "conversas" as const, label: "Conversas" }] : []),
  ];
  const current = available.some((t) => t.id === tab) ? tab : available[0]?.id;
  const tabsRef = useScrollActiveTab<HTMLDivElement>(current ?? "");

  return (
    <div>
      <header className={styles.header}>
        <h1 className={styles.title}>Integrações</h1>
        <p className={styles.subtitle}>
          Conecte Instagram, WhatsApp, landing pages e outros sistemas ao CRM (via n8n ou direto).
          <HelpTip label="API ou Webhook?">
            <span>
              <b>API</b> = outro sistema ENVIA dados para o CRM (ex.: o formulário do site cria um
              lead). Você gera uma credencial e entrega a quem faz a integração.
            </span>
            <span>
              <b>Webhook</b> = o CRM AVISA outro sistema quando algo acontece (ex.: lead ganho →
              planilha ou ERP). Você informa o endereço que vai receber os avisos.
            </span>
            <span>Na dúvida, fale com a GSM — a gente configura com você.</span>
          </HelpTip>
        </p>
      </header>

      {available.length === 0 ? (
        <EmptyState
          tone="forbidden"
          title="Integrações não contratadas"
          message="API, webhooks, WhatsApp e Instagram não fazem parte do plano desta organização. Fale com a GSM para ativar."
        />
      ) : (
        <>
          <div ref={tabsRef} className={styles.tabs} role="tablist">
            {available.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={current === t.id}
                className={`${styles.tab} ${current === t.id ? styles.tabActive : ""}`}
                onClick={() => setTab(t.id)}
              >
                {t.label}
              </button>
            ))}
          </div>
          {current === "api" && <ApiCredentialsTab canManageSecrets={!supporting} />}
          {current === "webhooks" && (
            <WebhooksTab canWrite={!readOnly} canManageSecrets={!supporting} />
          )}
          {current === "whatsapp" && <WhatsappTab readOnly={supporting} />}
          {current === "instagram" && <InstagramTab readOnly={supporting} />}
          {current === "conversas" && <MessagingSettingsTab readOnly={supporting} instagram={instagramEnabled} />}
        </>
      )}
    </div>
  );
}
