import type { Tenant } from "../types/tenant";

export const mockTenants: Tenant[] = [
  {
    id: "c1",
    name: "Clínica Bem Estar",
    category: "Clínica & Estética",
    avatarBg: "var(--tone-green-bg)",
    avatarColor: "var(--tone-green-text)",
  },
  {
    id: "c2",
    name: "Urban Store",
    category: "Loja / Varejo",
    avatarBg: "var(--tone-blue-bg)",
    avatarColor: "var(--tone-blue-text)",
  },
  {
    id: "c3",
    name: "ProServ Elétrica",
    category: "Prestador de Serviço",
    avatarBg: "rgba(245,177,61,.14)",
    avatarColor: "#f5b13d",
  },
];
