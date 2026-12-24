export type DrawerTab = "historico" | "tarefas" | "dados";

/** Atributos do painel de uma aba do painel do lead (fica montado, só escondido). */
export function tabPanelProps(idBase: string, tab: DrawerTab, active: DrawerTab) {
  return {
    role: "tabpanel",
    id: `${idBase}-panel-${tab}`,
    "aria-labelledby": `${idBase}-tab-${tab}`,
    hidden: tab !== active,
  } as const;
}
