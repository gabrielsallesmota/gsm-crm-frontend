import { useEffect, useState, type KeyboardEvent } from "react";
import { useSearchParams } from "react-router-dom";
import { Button } from "../components/common/Button";
import { AccountsView } from "../components/finance/AccountsView";
import { CategoriesView } from "../components/finance/CategoriesView";
import { DebtsView } from "../components/finance/DebtsView";
import { EntryFormModal } from "../components/finance/EntryFormModal";
import { ImportView } from "../components/finance/ImportView";
import { MonthView } from "../components/finance/MonthView";
import { PlanningView } from "../components/finance/PlanningView";
import { ReportsView } from "../components/finance/ReportsView";
import { RulesView } from "../components/finance/RulesView";
import {
  useFinanceAccounts,
  useFinanceCategories,
  useFinanceOverview,
  useFinanceProfiles,
} from "../hooks/useFinance";
import { usePageTitle } from "../hooks/usePageTitle";
import { useScrollActiveTab } from "../hooks/useScrollActiveTab";
import { currentMonth, shiftMonth } from "../utils/finance";
import { monthHeading } from "../utils/financeMonth";
import styles from "../components/finance/Finance.module.css";

type Tab = "mes" | "contas" | "relatorios" | "planejamento" | "regras" | "dividas" | "mais";
const TABS: [Tab, string][] = [
  ["mes", "Mês"],
  ["contas", "Contas e cartões"],
  ["relatorios", "Relatórios"],
  ["planejamento", "Planejamento"],
  ["regras", "Regras"],
  ["dividas", "Dívidas"],
];
/** Links antigos continuam abrindo a tela equivalente. */
const LEGACY: Record<string, Tab> = {
  painel: "mes",
  lancamentos: "mes",
  cartoes: "contas",
  importar: "mais",
  categorias: "mais",
};
const WITH_MONTH: Tab[] = ["mes", "contas", "planejamento", "regras"];

/**
 * Financeiro da GSM — área INTERNA (só platform staff), nunca de cliente. A tela principal é o mês,
 * com a separação PF × PJ. A aba ativa vive em `?aba=` (link compartilhável).
 */
export function FinancePage() {
  usePageTitle("Financeiro");
  const [params, setParams] = useSearchParams();
  const requested = params.get("aba") ?? "mes";
  const tab: Tab =
    requested === "mais" || TABS.some(([id]) => id === requested) ? (requested as Tab) : (LEGACY[requested] ?? "mes");
  const [month, setMonth] = useState(currentMonth());
  // Perfil escolhido no topo; vazio = consolidado. Vale para TODAS as abas.
  const [profileId, setProfileId] = useState<string | undefined>(undefined);
  const [creating, setCreating] = useState(false);
  const [cardForPurchase, setCardForPurchase] = useState<string | undefined>(undefined);
  const [accountFilter, setAccountFilter] = useState("");
  const [version, setVersion] = useState(0);
  const tabsRef = useScrollActiveTab<HTMLDivElement>(tab);

  const profiles = useFinanceProfiles();
  const profileList = profiles.data ?? [];
  const activeProfiles = profileList.filter((p) => !p.archived);
  const overview = useFinanceOverview(month, profileId);
  // Com as arquivadas: os formulários as ignoram sozinhos e o cadastro permite desarquivar.
  const categories = useFinanceCategories(true);
  const accounts = useFinanceAccounts(true);
  const catList = categories.data ?? [];
  const accList = accounts.data ?? [];

  // "+ Lançar" da barra inferior do celular chega como ?lancar=1.
  const wantsNew = params.get("lancar") === "1";
  useEffect(() => {
    if (!wantsNew) return;
    setCreating(true);
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        next.delete("lancar");
        return next;
      },
      { replace: true },
    );
  }, [wantsNew, setParams]);

  function changed() {
    setVersion((v) => v + 1);
    overview.reload();
    accounts.reload();
    categories.reload();
    profiles.reload();
  }

  function selectTab(next: Tab) {
    setParams(next === "mes" ? {} : { aba: next }, { replace: false });
  }

  /** Padrão WAI-ARIA das abas: setas, Home e End movem a seleção e o foco. */
  function onTabKey(e: KeyboardEvent<HTMLButtonElement>, id: Tab) {
    if (!["ArrowRight", "ArrowLeft", "Home", "End"].includes(e.key)) return;
    e.preventDefault();
    const index = TABS.findIndex(([t]) => t === id);
    const next =
      e.key === "Home" ? 0 : e.key === "End" ? TABS.length - 1 : (index + (e.key === "ArrowRight" ? 1 : -1) + TABS.length) % TABS.length;
    const target = TABS[next]![0];
    selectTab(target);
    document.getElementById(`fin-tab-${target}`)?.focus();
  }

  function newPurchase(accountId: string) {
    setCardForPurchase(accountId);
    setCreating(true);
  }

  const inTabs = tab !== "mais";

  return (
    <div className={styles.page}>
      <div className={styles.topHeader}>
        <h1 className={styles.title}>Financeiro</h1>
        {WITH_MONTH.includes(tab) && (
          <div className={styles.monthNav}>
            <button type="button" className={styles.iconBtn} aria-label="Mês anterior" onClick={() => setMonth(shiftMonth(month, -1))}>
              ‹
            </button>
            <span className={styles.monthTitle} aria-live="polite">{monthHeading(month)}</span>
            <button type="button" className={styles.iconBtn} aria-label="Próximo mês" onClick={() => setMonth(shiftMonth(month, 1))}>
              ›
            </button>
            {month !== currentMonth() && <Button onClick={() => setMonth(currentMonth())}>Hoje</Button>}
          </div>
        )}
        <div className={styles.headerEnd}>
          <label className={styles.inlineLabel}>
            <span className={styles.profileText}>Perfil</span>
            <select className={styles.control} value={profileId ?? ""} onChange={(e) => setProfileId(e.target.value || undefined)}>
              <option value="">Consolidado</option>
              {activeProfiles.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </label>
          <span className={styles.headerNew}>
            <Button variant="primary" onClick={() => setCreating(true)}>+ Lançar</Button>
          </span>
        </div>
      </div>

      <div className={styles.navRow}>
        <div ref={tabsRef} className={styles.tabs} role="tablist" aria-label="Seções do financeiro">
          {TABS.map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              id={`fin-tab-${id}`}
              aria-selected={tab === id}
              aria-controls="fin-panel"
              tabIndex={tab === id || (!inTabs && id === "mes") ? 0 : -1}
              onKeyDown={(e) => onTabKey(e, id)}
              className={tab === id ? `${styles.tab} ${styles.tabActive}` : styles.tab}
              onClick={() => selectTab(id)}
            >
              {label}
            </button>
          ))}
        </div>
        <button type="button" className={styles.linkButton} aria-current={tab === "mais" ? "page" : undefined} onClick={() => selectTab("mais")}>
          Mais: importar, cadastros, lixeira
        </button>
      </div>

      <div id="fin-panel" role="tabpanel" aria-labelledby={inTabs ? `fin-tab-${tab}` : undefined} aria-label={inTabs ? undefined : "Mais"}>
        {tab === "mes" && (
          <MonthView
            month={month}
            profileId={profileId}
            version={version}
            categories={catList}
            accounts={accList}
            profiles={profileList}
            accountFilter={accountFilter}
            onClearAccount={() => setAccountFilter("")}
            onChanged={changed}
            onNewEntry={() => setCreating(true)}
            onOpen={selectTab}
          />
        )}
        {tab === "contas" && (
          <AccountsView
            accounts={accList}
            profiles={profileList}
            profileId={profileId}
            categories={catList}
            overview={overview.data ?? undefined}
            version={version}
            onChanged={changed}
            onViewEntries={(accountId) => {
              setAccountFilter(accountId);
              selectTab("mes");
            }}
            onNewPurchase={newPurchase}
          />
        )}
        {tab === "relatorios" && (
          <ReportsView
            profiles={profileList}
            profileId={profileId}
            onPickProfile={setProfileId}
            accounts={accList}
            categories={catList}
            version={version}
            onChanged={changed}
          />
        )}
        {tab === "planejamento" && (
          <PlanningView profiles={profileList} profileId={profileId} accounts={accList} month={month} version={version} onChanged={changed} />
        )}
        {tab === "regras" && (
          <RulesView
            month={month}
            profileId={profileId}
            version={version}
            profiles={profileList}
            accounts={accList}
            categories={catList}
            onChanged={changed}
            onOpen={selectTab}
          />
        )}
        {tab === "dividas" && (
          <DebtsView profileId={profileId} version={version} profiles={profileList} accounts={accList} categories={catList} onChanged={changed} />
        )}
        {tab === "mais" && (
          <div>
            <ImportView accounts={accList} categories={catList} profiles={profileList} profileId={profileId} onChanged={changed} />
            <CategoriesView categories={catList} accounts={accList} profiles={profileList} profileId={profileId} version={version} onChanged={changed} />
          </div>
        )}
      </div>

      {creating && (
        <EntryFormModal
          entry={null}
          categories={catList}
          accounts={accList}
          profiles={profileList}
          defaults={{ ...(profileId ? { profileId } : {}), ...(cardForPurchase ? { accountId: cardForPurchase } : {}) }}
          onClose={() => {
            setCreating(false);
            setCardForPurchase(undefined);
          }}
          onSaved={changed}
        />
      )}
    </div>
  );
}
