import { useState } from "react";
import type { FinAccount, FinCategory, FinEntry, FinProfile } from "../../types/finance";
import type { AccrualRow, CashFlowRow, CategoryReport, PjReport } from "../../types/financeReports";
import { Button } from "../common/Button";
import { EmptyState } from "../common/EmptyState";
import { SkeletonRows } from "../common/Skeleton";
import { useAsyncResource } from "../../hooks/useAsyncResource";
import { financeService } from "../../services/FinanceService";
import { barRatio, currentMonth, deltaPercent, formatCents, formatDelta, monthTitle, shiftMonth } from "../../utils/finance";
import { dayMonth, monthName, monthRange, previousDay } from "../../utils/financeMonth";
import { EntrySheets } from "./EntrySheets";
import { ExportCsvModal } from "./ExportCsvModal";
import { PeriodsSection, ReportTables } from "./ReportTables";
import styles from "./Finance.module.css";

type Period = "1" | "3" | "6" | "12" | "year";
type Regime = "accrual" | "cash";

const PERIODS: [Period, string][] = [
  ["1", "Mês"],
  ["3", "3 meses"],
  ["6", "6 meses"],
  ["12", "12 meses"],
  ["year", "Ano"],
];

const SIDE = "side";

interface MonthTotals {
  month: string;
  income: number;
  expense: number;
}

/** Série mensal do perfil no regime escolhido (competência = vencimento; caixa = baixa). */
async function series(profileId: string, months: number, regime: Regime): Promise<MonthTotals[]> {
  if (regime === "cash") {
    const r = await financeService.report<{ rows: CashFlowRow[] }>("cash-flow", { profile_id: profileId, months });
    return r.rows.map((x) => ({ month: x.month, income: x.inflowCents, expense: x.outflowCents }));
  }
  const r = await financeService.report<{ rows: AccrualRow[] }>("accrual", { profile_id: profileId, months });
  return r.rows.map((x) => ({ month: x.month, income: x.incomeCents, expense: x.expenseCents }));
}

const total = (rows: MonthTotals[], key: "income" | "expense") => rows.reduce((s, r) => s + r[key], 0);

/**
 * Relatórios: período, PJ / PF / lado a lado e competência × caixa. PF e PJ nunca são somados: o
 * pró-labore sai de um e entra no outro.
 */
export function ReportsView({
  profiles,
  profileId,
  onPickProfile,
  accounts,
  categories,
  version,
  onChanged,
}: {
  profiles: FinProfile[];
  profileId: string | undefined;
  onPickProfile: (id: string | undefined) => void;
  accounts: FinAccount[];
  categories: FinCategory[];
  version: number;
  onChanged: () => void;
}) {
  const active = profiles.filter((p) => !p.archived);
  const [period, setPeriod] = useState<Period>("12");
  const [regime, setRegime] = useState<Regime>("accrual");
  const [side, setSide] = useState(false);
  const [local, setLocal] = useState<string | undefined>(undefined);
  const [exporting, setExporting] = useState(false);
  const [tables, setTables] = useState(false);
  const first = (active.find((p) => p.kind === "pj") ?? active[0])?.id;
  const view = side ? SIDE : (profileId ?? local ?? first);
  const months = period === "year" ? Number(currentMonth().slice(5, 7)) : Number(period);
  const from = `${shiftMonth(currentMonth(), 1 - months)}-01`;
  const to = monthRange(currentMonth()).to;
  const span = months === 1 ? "no mês" : `nos ${months} meses`;

  const all = useAsyncResource(
    async () =>
      Promise.all(
        active.map(async (p) => ({ profile: p, rows: await series(p.id, Math.min(36, months * 2), regime) })),
      ),
    [active.map((p) => p.id).join(), months, regime, version],
  );
  const data = (all.data ?? []).map((d) => ({
    profile: d.profile,
    current: d.rows.slice(-months),
    previous: d.rows.slice(-2 * months, -months),
  }));
  const shown = side ? data : data.filter((d) => d.profile.id === view);
  const single = !side ? shown[0] : undefined;

  function pick(id: string) {
    if (id === SIDE) setSide(true);
    else {
      setSide(false);
      setLocal(id);
      if (profileId) onPickProfile(id);
    }
  }

  const options: [string, string][] = [
    ...active.map((p): [string, string] => [p.id, active.filter((x) => x.kind === p.kind).length > 1 ? p.name : p.kind.toUpperCase()]),
    [SIDE, "Lado a lado"],
  ];

  return (
    <div>
      <div className={styles.reportBar}>
        <Segmented label="Período" value={period} options={PERIODS} onChange={setPeriod} />
        <Segmented label="Perfil do relatório" value={view ?? SIDE} options={options} onChange={pick} />
        <Segmented
          label="Regime"
          value={regime}
          options={[["accrual", "Competência"], ["cash", "Caixa"]]}
          onChange={setRegime}
        />
        <Button onClick={() => setExporting(true)}>Exportar CSV</Button>
      </div>
      <p className={styles.tileNote}>
        {regime === "accrual"
          ? "Competência: cada valor entra no mês em que vence."
          : "Caixa: cada valor entra na data em que foi pago ou recebido (cartão sai no pagamento da fatura)."}
      </p>

      {all.error && (
        <EmptyState title="Não deu para carregar" message={all.error.message} actions={[{ label: "Tentar de novo", onClick: all.reload }]} />
      )}
      {!all.error && !all.data && <SkeletonRows rows={4} label="Gerando o relatório" />}

      {single && (
        <>
          <Kpis current={single.current} previous={single.previous} span={span} />
          <Chart title={`Receitas × despesas · ${single.profile.name}`} rows={single.current} />
        </>
      )}
      {side && data.length > 0 && (
        <div className={styles.cols}>
          {data.map((d) => (
            <div key={d.profile.id}>
              <Chart title={`Receitas × despesas · ${d.profile.name}`} rows={d.current} />
            </div>
          ))}
        </div>
      )}

      {all.data && (
        <div className={styles.cols}>
          <div>
            {shown.map((d) => (
              <Categories
                key={d.profile.id}
                profile={d.profile}
                showName={side}
                from={from}
                to={to}
                months={months}
                version={version}
              />
            ))}
            {single && months === 1 && <Daily profileId={single.profile.id} version={version} />}
          </div>
          <div>
            <section className={styles.panelPad} aria-label="Perfis lado a lado">
              <h2 className={styles.panelTitle}>PF × PJ, lado a lado</h2>
              <div className={styles.tableWrapPlain} role="region" aria-label="Comparação entre perfis" tabIndex={0}>
                <table className={styles.miniTable}>
                  <thead>
                    <tr>
                      <th>Perfil</th>
                      <th>Receitas</th>
                      <th>Despesas</th>
                      <th>Resultado</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.map((d) => (
                      <tr key={d.profile.id}>
                        <th scope="row">{d.profile.name}</th>
                        <td>{formatCents(total(d.current, "income"))}</td>
                        <td>{formatCents(total(d.current, "expense"))}</td>
                        <td>{formatCents(total(d.current, "income") - total(d.current, "expense"))}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className={styles.tileNote}>Sem total somado: o pró-labore sai da PJ e entra na PF.</p>
            </section>
            {shown
              .filter((d) => d.profile.kind === "pj")
              .map((d) => (
                <Managerial key={d.profile.id} profile={d.profile} from={from} to={to} version={version} />
              ))}
            {shown.map((d) => (
              <Biggest
                key={d.profile.id}
                profile={d.profile}
                showName={side}
                from={from}
                to={to}
                regime={regime}
                version={version}
                categories={categories}
                accounts={accounts}
                profiles={profiles}
                onChanged={onChanged}
              />
            ))}
          </div>
        </div>
      )}

      <div className={styles.panelPad}>
        <Button onClick={() => setTables((v) => !v)} aria-expanded={tables}>
          {tables ? "Fechar os relatórios em tabela" : "Todos os relatórios (extrato, patrimônio, faturas…)"}
        </Button>
        {tables && <ReportTables profiles={profiles} profileId={profileId} accounts={accounts} />}
      </div>
      <PeriodsSection profiles={profiles} profileId={profileId} />

      {exporting && (
        <ExportCsvModal
          filter={{ ...(view && view !== SIDE ? { profileId: view } : {}), dateFrom: from, dateTo: to }}
          onClose={() => setExporting(false)}
        />
      )}
    </div>
  );
}

function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: [T, string][];
  onChange: (v: T) => void;
}) {
  return (
    <div className={styles.pills} role="group" aria-label={label}>
      {options.map(([v, text]) => (
        <button key={v} type="button" aria-pressed={value === v} className={value === v ? `${styles.pill} ${styles.pillOn}` : styles.pill} onClick={() => onChange(v)}>
          {text}
        </button>
      ))}
    </div>
  );
}

function Kpis({ current, previous, span }: { current: MonthTotals[]; previous: MonthTotals[]; span: string }) {
  const income = total(current, "income");
  const expense = total(current, "expense");
  const result = income - expense;
  const versus = (now: number, before: number) =>
    previous.length ? ` · ${formatDelta(deltaPercent(now, before))} vs. período anterior` : "";
  const cards: [string, number, string, string][] = [
    ["Receitas", income, styles.positive!, `${span}${versus(income, total(previous, "income"))}`],
    ["Despesas", expense, styles.negative!, `${span}${versus(expense, total(previous, "expense"))}`],
    ["Resultado", result, result >= 0 ? styles.positive! : styles.negative!, income > 0 ? `${Math.round((result / income) * 100)}% da receita` : "sem receita no período"],
    ["Média mensal de gastos", Math.round(expense / Math.max(1, current.length)), "", span],
  ];
  return (
    <section className={styles.tiles} aria-label="Resumo do período">
      {cards.map(([label, value, tone, note]) => (
        <div key={label} className={styles.tile}>
          <h2 className={styles.tileLabel}>{label}</h2>
          <p className={`${styles.tileValueSm} ${tone}`}>{formatCents(value)}</p>
          <p className={styles.tileNote}>{note}</p>
        </div>
      ))}
    </section>
  );
}

const short = (month: string) => monthName(month).slice(0, 3);

function Chart({ title, rows }: { title: string; rows: MonthTotals[] }) {
  const max = Math.max(1, ...rows.flatMap((r) => [r.income, r.expense]));
  return (
    <section className={styles.panelPad} aria-label={title}>
      <h2 className={styles.panelTitle}>{title}</h2>
      <div className={styles.bars} aria-hidden="true">
        {rows.map((r) => (
          <div key={r.month} className={styles.barsMonth}>
            <div className={styles.barsPair}>
              <span className={styles.barIn} style={{ height: `${barRatio(r.income, max) * 100}%` }} />
              <span className={styles.barOut} style={{ height: `${barRatio(r.expense, max) * 100}%` }} />
            </div>
            <span className={styles.tileNote}>{short(r.month)}</span>
          </div>
        ))}
      </div>
      <p className={styles.tileNote} aria-hidden="true">
        <span className={`${styles.dot} ${styles.barIn}`} />Receitas <span className={`${styles.dot} ${styles.barOut}`} />Despesas
      </p>
      <div className="sr-only">
        <table>
          <caption>{title}</caption>
          <thead>
            <tr><th scope="col">Mês</th><th scope="col">Receitas</th><th scope="col">Despesas</th></tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.month}>
                <th scope="row">{monthTitle(r.month)}</th>
                <td>{formatCents(r.income)}</td>
                <td>{formatCents(r.expense)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Categories({
  profile,
  showName,
  from,
  to,
  months,
  version,
}: {
  profile: FinProfile;
  showName: boolean;
  from: string;
  to: string;
  months: number;
  version: number;
}) {
  const [kind, setKind] = useState<"expense" | "income">("expense");
  const report = useAsyncResource(async () => {
    const before = previousDay(from);
    const load = (dateFrom: string, dateTo: string) =>
      financeService.report<CategoryReport>("by-category", { profile_id: profile.id, date_from: dateFrom, date_to: dateTo, kind });
    const [now, previous] = await Promise.all([
      load(from, to),
      load(`${shiftMonth(from.slice(0, 7), -months)}-01`, before),
    ]);
    return { now, previous };
  }, [profile.id, from, to, months, kind, version]);
  const rows = report.data?.now.rows ?? [];
  const max = Math.max(1, ...rows.map((r) => r.totalCents));
  const past = new Map((report.data?.previous.rows ?? []).map((r) => [r.categoryId ?? r.name, r.totalCents]));
  const title = `${kind === "expense" ? "Para onde foi o dinheiro" : "De onde veio o dinheiro"}${showName ? ` · ${profile.name}` : ""}`;
  return (
    <section className={styles.panelPad} aria-label={title}>
      <div className={styles.sectionHead}>
        <h2 className={styles.panelTitle}>{title}</h2>
        <Segmented label={`Tipo (${profile.name})`} value={kind} options={[["expense", "Despesas"], ["income", "Receitas"]]} onChange={setKind} />
      </div>
      {report.error ? (
        <p className={styles.empty}>Não foi possível carregar as categorias.</p>
      ) : !report.data ? (
        <SkeletonRows rows={3} label="Carregando as categorias" />
      ) : rows.length === 0 ? (
        <p className={styles.empty}>Sem lançamentos no período.</p>
      ) : (
        <ul className={styles.catList}>
          {rows.map((r) => {
            const delta = deltaPercent(r.totalCents, past.get(r.categoryId ?? r.name) ?? 0);
            const bad = delta !== null && (kind === "expense" ? delta > 0 : delta < 0);
            return (
              <li key={r.categoryId ?? r.name}>
                <div className={styles.catHead}>
                  <span className={styles.catName}>
                    <span className={styles.dot} style={{ background: r.color }} aria-hidden="true" />
                    {r.name}
                    <span className={styles.rowMeta}> {r.share === null ? "" : `${Math.round(r.share * 100)}%`}</span>
                  </span>
                  <span>
                    <strong>{formatCents(r.totalCents)}</strong>{" "}
                    <span className={bad ? styles.negative : styles.rowMeta}>{delta === null ? "" : formatDelta(delta)}</span>
                  </span>
                </div>
                <div className={styles.track} aria-hidden="true">
                  <div className={styles.fill} style={{ width: `${barRatio(r.totalCents, max) * 100}%`, background: r.color }} />
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <p className={styles.tileNote}>Categorias por competência.</p>
    </section>
  );
}

function Daily({ profileId, version }: { profileId: string; version: number }) {
  const dashboard = useAsyncResource(() => financeService.dashboard(currentMonth(), profileId), [profileId, version]);
  const daily = dashboard.data?.daily ?? [];
  if (daily.length === 0) return null;
  return (
    <section className={styles.panelPad} aria-label="Movimento por dia">
      <h2 className={styles.panelTitle}>Movimento por dia</h2>
      <ul className={styles.lines}>
        {daily.map((d) => (
          <li key={d.date} className={styles.line}>
            <span>{dayMonth(d.date)}</span>
            <span className={styles.rowActions}>
              {d.expense > 0 && <span className={styles.negative}>− {formatCents(d.expense)}</span>}
              {d.income > 0 && <span className={styles.positive}>+ {formatCents(d.income)}</span>}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Managerial({ profile, from, to, version }: { profile: FinProfile; from: string; to: string; version: number }) {
  const [detail, setDetail] = useState(false);
  const report = useAsyncResource(
    () => financeService.report<PjReport>("pj-management", { profile_id: profile.id, date_from: from, date_to: to }),
    [profile.id, from, to, version],
  );
  const r = report.data && report.data.costs ? report.data : null;
  if (!r) return report.error ? <p className={styles.empty}>Não foi possível carregar o gerencial PJ.</p> : null;
  const lines: [string, number][] = [
    [`Provisão de imposto${r.taxProvisionBps !== null ? ` (${r.taxProvisionBps / 100}%)` : " (não configurada)"}`, r.taxProvisionCents],
    ["Custos fixos", r.costs.fixed],
    ["Custos variáveis", r.costs.variable],
    ["Custos sem classificação", r.costs.unclassified],
    ["Pró-labore", r.proLaboreCents],
    ["Resultado operacional", r.operatingResultCents],
  ];
  return (
    <section className={styles.panelPad} aria-label="Gerencial PJ">
      <h2 className={styles.panelTitle}>Gerencial PJ</h2>
      <ul className={styles.lines}>
        {lines.map(([label, value]) => (
          <li key={label} className={styles.line}>
            <span>{label}</span>
            <span>{formatCents(value)}</span>
          </li>
        ))}
      </ul>
      <p className={styles.tileNote}>
        Margem {r.margin === null ? "—" : `${(r.margin * 100).toFixed(1).replace(".", ",")}%`} · lucros distribuídos{" "}
        {formatCents(r.profitDistributionCents)} (não é custo). {r.disclaimer}
      </p>
      <Button onClick={() => setDetail((v) => !v)} aria-expanded={detail}>Ver por cliente e projeto</Button>
      {detail &&
        ([["Por cliente", r.byClient], ["Por projeto", r.byProject]] as const).map(([title, rows]) => (
          <div key={title}>
            <h3 className={styles.lineTitle}>{title}</h3>
            {rows.length === 0 ? (
              <p className={styles.empty}>Nada informado no período.</p>
            ) : (
              <ul className={styles.lines}>
                {rows.map((c) => (
                  <li key={c.name ?? ""} className={styles.line}>
                    <span>{c.name}</span>
                    <span className={styles.rowMeta}>
                      receita {formatCents(c.incomeCents)} · custos {formatCents(c.expenseCents)} · resultado {formatCents(c.resultCents)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))}
    </section>
  );
}

function Biggest({
  profile,
  showName,
  from,
  to,
  regime,
  version,
  categories,
  accounts,
  profiles,
  onChanged,
}: {
  profile: FinProfile;
  showName: boolean;
  from: string;
  to: string;
  regime: Regime;
  version: number;
  categories: FinCategory[];
  accounts: FinAccount[];
  profiles: FinProfile[];
  onChanged: () => void;
}) {
  const [open, setOpen] = useState<FinEntry | null>(null);
  const list = useAsyncResource(
    () =>
      financeService.listEntries({
        profileId: profile.id,
        kind: "expense",
        dateFrom: from,
        dateTo: to,
        sort: "amount",
        ...(regime === "cash" ? { status: "paid" as const } : {}),
        pageSize: 5,
      }),
    [profile.id, from, to, regime, version],
  );
  const names = new Map(categories.map((c) => [c.id, c.name]));
  const items = list.data?.items ?? [];
  const title = `Maiores despesas${showName ? ` · ${profile.name}` : ""}`;
  return (
    <section className={styles.panelPad} aria-label={title}>
      <h2 className={styles.panelTitle}>{title}</h2>
      {list.data && items.length === 0 && <p className={styles.empty}>Nenhuma despesa no período.</p>}
      <ul className={styles.lines}>
        {items.map((e) => (
          <li key={e.id}>
            <button type="button" className={`${styles.line} ${styles.lineButton}`} onClick={() => setOpen(e)} aria-haspopup="dialog">
              <span className={styles.lineMain}>
                <strong>{e.description}</strong>
                <span className={styles.rowMeta}> · {dayMonth(e.dueDate ?? e.entryDate)} · {names.get(e.categoryId ?? "") ?? "Sem categoria"}</span>
              </span>
              <span>{formatCents(e.amountCents)}</span>
            </button>
          </li>
        ))}
      </ul>
      {open && (
        <EntrySheets entry={open} categories={categories} accounts={accounts} profiles={profiles} onClose={() => setOpen(null)} onChanged={onChanged} />
      )}
    </section>
  );
}
