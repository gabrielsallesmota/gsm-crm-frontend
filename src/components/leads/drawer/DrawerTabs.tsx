import { useRef, type KeyboardEvent } from "react";
import type { DrawerTab } from "../../../utils/drawerTabs";
import styles from "../LeadDrawer.module.css";

const TABS: { id: DrawerTab; label: string }[] = [
  { id: "historico", label: "Histórico" },
  { id: "tarefas", label: "Tarefas" },
  { id: "dados", label: "Dados" },
];

/** Abas do painel do lead: setas, Home e End trocam a aba (foco acompanha). */
export function DrawerTabs({
  idBase,
  active,
  onSelect,
}: {
  idBase: string;
  active: DrawerTab;
  onSelect: (tab: DrawerTab) => void;
}) {
  const listRef = useRef<HTMLDivElement>(null);

  function onKeyDown(e: KeyboardEvent) {
    const index = TABS.findIndex((t) => t.id === active);
    const last = TABS.length - 1;
    const next =
      e.key === "ArrowRight"
        ? (index + 1) % TABS.length
        : e.key === "ArrowLeft"
          ? (index + last) % TABS.length
          : e.key === "Home"
            ? 0
            : e.key === "End"
              ? last
              : null;
    if (next === null) return;
    e.preventDefault();
    onSelect(TABS[next]!.id);
    listRef.current?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus();
  }

  return (
    <div ref={listRef} className={styles.tabs} role="tablist" aria-label="Seções do lead">
      {TABS.map((t) => (
        <button
          key={t.id}
          type="button"
          role="tab"
          id={`${idBase}-tab-${t.id}`}
          aria-controls={`${idBase}-panel-${t.id}`}
          aria-selected={t.id === active}
          tabIndex={t.id === active ? 0 : -1}
          className={t.id === active ? `${styles.tab} ${styles.tabActive}` : styles.tab}
          onClick={() => onSelect(t.id)}
          onKeyDown={onKeyDown}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}
