export const ROUTES = {
  login: "/login",
  forgotPassword: "/esqueci-senha",
  resetPassword: "/redefinir-senha",
  forcedPasswordChange: "/trocar-senha",
  dashboard: "/dashboard",
  pipeline: "/pipeline",
  leads: "/leads",
  leadDetail: (id: string) => `/leads/${id}`,
  conversas: "/conversas",
  conversaDetail: (id: string) => `/conversas/${id}`,
  clientes: "/clientes",
  financeiro: "/financeiro",
  clienteDetail: (id: string) => `/clientes/${id}`,
  sdrCampanhas: "/sdr/campanhas",
  sdrCampanhaNova: "/sdr/campanhas/nova",
  sdrCampanhaEditar: (id: string) => `/sdr/campanhas/${id}`,
  sdrCampanhaExecucao: (campaignId: string, runId: string) =>
    `/sdr/campanhas/${campaignId}/execucoes/${runId}`,
  sdrPresets: "/sdr/presets",
  sdrCandidates: "/sdr/candidates",
  sdrCandidateDetail: (id: string) => `/sdr/candidates/${id}`,
  sdrCobertura: "/sdr/cobertura",
  sdrProspectarHoje: "/sdr/prospectar-hoje",
  sdrDashboard: "/sdr/dashboard",
  tarefas: "/tarefas",
  agenda: "/agenda",
  relatorios: "/relatorios",
  configuracoes: "/configuracoes",
  integracoes: "/configuracoes/integracoes",
  instagramRetorno: "/configuracoes/integracoes/instagram/callback",
  // Central de Notificações (CRM-003B.3).
  notificacoes: "/configuracoes/notificacoes",
  minhasNotificacoes: "/perfil/notificacoes",
  // Automações comerciais (CRM-003C).
  automacoes: "/configuracoes/automacoes",
  // Plataforma de automações (ADR 0015): o que a GSM opera para a empresa — só leitura.
  servicosContratados: "/configuracoes/servicos-contratados",
  // Conexões Google/Microsoft (CRM-003B.4/B.5).
  minhasConexoes: "/perfil/conexoes",
  // Redirect URI fixo do OAuth (o backend valida; não leva o provedor).
  conexoesRetorno: "/perfil/conexoes/callback",
  // "Equipe" (Etapa 4). `/usuarios` continua redirecionando para cá.
  equipe: "/equipe",
  usuarios: "/usuarios",
  perfil: "/perfil",
  // Control plane da GSM (Etapa 2) — só platform staff.
  platform: "/platform",
  platformOrganizations: "/platform/organizations",
  platformOrganizationNew: "/platform/organizations/new",
  platformOrganization: (id: string) => `/platform/organizations/${id}`,
  platformTenantServices: (orgId: string, tenantId: string) =>
    `/platform/organizations/${orgId}/tenants/${tenantId}/services`,
  platformAudit: "/platform/audit",
  platformSessions: "/platform/support-sessions",
  platformN8n: "/platform/n8n-integrations",
  platformAutomations: "/platform/automations",
} as const;
