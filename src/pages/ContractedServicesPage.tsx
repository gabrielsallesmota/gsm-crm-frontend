import { usePageTitle } from "../hooks/usePageTitle";
import { ContractedServices } from "../components/automations/ContractedServices";
import notify from "../components/notifications/Notifications.module.css";
import styles from "../components/integrations/Integrations.module.css";

/**
 * Configurações → Serviços contratados (feature `automations` + `automations.view`). Só leitura:
 * a GSM configura, ativa, pausa e renova; a empresa acompanha contrato, franquia, execuções e as
 * conversas do chatbot.
 */
export function ContractedServicesPage() {
  usePageTitle("Serviços contratados");
  return (
    <div>
      <header className={styles.header}>
        <h1 className={styles.title}>Serviços contratados</h1>
        <p className={styles.subtitle}>
          Os serviços sob medida que a GSM opera para a sua empresa: vigência do contrato, consumo
          da franquia no ciclo de 30 dias, execuções e conversas do chatbot.
        </p>
      </header>
      <p className={`${notify.notice} ${notify.info}`}>
        Quem configura estes serviços é a GSM. Para mudar algo (franquia, horário de relatório,
        destinatários), fale com a GSM.
      </p>
      <ContractedServices />
    </div>
  );
}
