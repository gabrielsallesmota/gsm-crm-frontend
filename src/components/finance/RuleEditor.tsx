import { useId, useState } from "react";
import type { FinAccount, FinCategory, FinGoal, FinProfile, TransferKind } from "../../types/finance";
import { TRANSFER_KIND_LABEL } from "../../types/finance";
import type { Debt, DestinationType, Rule, RuleDestination, RuleTrigger, Simulation } from "../../types/financeRules";
import { Button } from "../common/Button";
import { CurrencyInput } from "../common/CurrencyInput";
import { Modal } from "../common/Modal";
import { useToast } from "../../hooks/useToast";
import { financeService } from "../../services/FinanceService";
import { formatCents } from "../../utils/finance";
import { monthName } from "../../utils/financeMonth";
import { splitShares } from "../../utils/financeRules";
import form from "../common/Form.module.css";
import styles from "./Finance.module.css";

interface Draft {
  id: string | undefined;
  type: DestinationType;
  /** Categoria (despesa), meta, conta reserva ou dívida. */
  target: "category" | "goal" | "account" | "debt";
  targetId: string;
  mode: "percent" | "fixed";
  percent: string;
  fixed: number;
  description: string;
  categoryId: string | null;
}

const toDraft = (d: RuleDestination): Draft => ({
  id: d.id,
  type: d.type,
  target: d.type === "debt" ? "debt" : d.type === "expense" ? "category" : d.goalId ? "goal" : "account",
  targetId: (d.type === "debt" ? d.debtId : d.type === "expense" ? d.categoryId : (d.goalId ?? d.accountId)) ?? "",
  mode: d.fixedCents !== null ? "fixed" : "percent",
  percent: d.shareBps === null ? "" : String(d.shareBps / 100).replace(".", ","),
  fixed: (d.fixedCents ?? 0) / 100,
  description: d.description ?? "",
  categoryId: d.categoryId,
});

const EMPTY: Draft = {
  id: undefined,
  type: "expense",
  target: "category",
  targetId: "",
  mode: "percent",
  percent: "",
  fixed: 0,
  description: "",
  categoryId: null,
};

const bps = (d: Draft): number => Math.round(Number(d.percent.replace("%", "").replace(",", ".").trim() || 0) * 100);

const toDestination = (d: Draft): RuleDestination => ({
  ...(d.id ? { id: d.id } : {}),
  type: d.type,
  shareBps: d.mode === "percent" ? bps(d) : null,
  fixedCents: d.mode === "fixed" ? Math.round(d.fixed * 100) : null,
  description: d.description.trim() || null,
  categoryId: d.type === "expense" ? d.targetId || null : d.type === "debt" ? d.categoryId : null,
  accountId: d.target === "account" ? d.targetId : null,
  goalId: d.target === "goal" ? d.targetId : null,
  debtId: d.target === "debt" ? d.targetId : null,
});

const toggle = <T,>(list: T[], item: T): T[] =>
  list.includes(item) ? list.filter((x) => x !== item) : [...list, item];

/** Cria ou edita uma regra. Nada de base fixa no código: o dono escolhe o que conta como salário. */
export function RuleEditor({
  rule,
  profiles,
  accounts,
  categories,
  goals,
  debts,
  defaultProfileId,
  nextPosition,
  simulation,
  onClose,
  onSaved,
}: {
  rule: Rule | null;
  profiles: FinProfile[];
  accounts: FinAccount[];
  categories: FinCategory[];
  goals: FinGoal[];
  debts: Debt[];
  defaultProfileId: string;
  nextPosition: number;
  simulation: Simulation | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { toast, toastError } = useToast();
  const uid = useId();
  const [name, setName] = useState(rule?.name ?? "");
  const [profileId, setProfileId] = useState(rule?.profileId ?? defaultProfileId);
  const [position, setPosition] = useState(rule?.position ?? nextPosition);
  const [trigger, setTrigger] = useState<RuleTrigger>(rule?.trigger ?? "on_receipt");
  const [includeIncome, setIncludeIncome] = useState(rule?.base.includeIncome ?? true);
  const [categoryIds, setCategoryIds] = useState<string[]>(rule?.base.categoryIds ?? []);
  const [accountIds, setAccountIds] = useState<string[]>(rule?.base.accountIds ?? []);
  const [kinds, setKinds] = useState<TransferKind[]>(rule?.base.transferKinds ?? []);
  const [pickedSource, setSource] = useState(rule?.sourceAccountId ?? "");
  const [validFrom, setValidFrom] = useState(rule?.validFrom ?? "");
  const [validUntil, setValidUntil] = useState(rule?.validUntil ?? "");
  const [drafts, setDrafts] = useState<Draft[]>(rule ? rule.destinations.map(toDraft) : [EMPTY]);
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState(false);

  const own = accounts.filter((a) => !a.archived && a.kind !== "cartao" && a.profileId === profileId);
  const sourceId = own.some((a) => a.id === pickedSource) ? pickedSource : (own[0]?.id ?? "");
  const incomeCategories = categories.filter((c) => !c.archived && c.profileId === profileId && c.kind === "income");
  const expenseCategories = categories.filter((c) => !c.archived && c.profileId === profileId && c.kind === "expense");
  const ownGoals = goals.filter((g) => !g.archived && g.profileId === profileId);
  const ownDebts = debts.filter((d) => !d.archived && d.profileId === profileId);

  const percentTotal = drafts.reduce((s, d) => s + (d.mode === "percent" ? bps(d) : 0), 0);
  const complete = (d: Draft) =>
    (d.type === "expense" || d.targetId !== "") && (d.mode === "percent" ? bps(d) > 0 : d.fixed > 0);
  const baseOk = includeIncome || kinds.length > 0;
  const problem = !name.trim()
    ? "Dê um nome à regra."
    : !sourceId
      ? "Cadastre uma conta neste perfil."
      : !baseOk
        ? "Escolha o que conta como entrada: receitas ou algum tipo de transferência."
        : !drafts.every(complete)
          ? "Preencha o destino e a parte de cada linha."
          : percentTotal > 10_000
            ? "Os percentuais passam de 100%."
            : null;

  const base = simulation?.profileId === profileId && trigger === "month_close" ? simulation.leftoverCents : null;
  const preview =
    base !== null && base > 0 && drafts.every((d) => d.mode === "percent")
      ? splitShares(base, drafts.map(bps)).map(formatCents).join(" e ")
      : "";

  function change(index: number, patch: Partial<Draft>) {
    setDrafts((list) => list.map((d, i) => (i === index ? { ...d, ...patch } : d)));
  }

  function pickTarget(index: number, value: string) {
    const [target, targetId = ""] = value.split(":") as [Draft["target"], string?];
    change(index, {
      target,
      targetId,
      type: target === "category" ? "expense" : target === "debt" ? "debt" : "save",
    });
  }

  async function save() {
    setBusy(true);
    try {
      const input = {
        profileId,
        name: name.trim(),
        trigger,
        position,
        validFrom: validFrom || null,
        validUntil: validUntil || null,
        sourceAccountId: sourceId,
        base: { includeIncome, categoryIds, accountIds, transferKinds: kinds },
        destinations: drafts.map(toDestination),
      };
      if (rule) {
        // Perfil e gatilho não mudam depois de criada.
        const { name: n, position: order, validUntil: until, sourceAccountId, base: what, destinations, validFrom: from } = input;
        await financeService.updateRule(rule.id, {
          name: n,
          position: order,
          validUntil: until,
          sourceAccountId,
          base: what,
          destinations,
          ...(from ? { validFrom: from } : {}),
        });
      } else {
        const { validFrom: from, ...rest } = input;
        await financeService.createRule({ ...rest, ...(from ? { validFrom: from } : {}) });
      }
      toast(rule ? "Regra atualizada" : "Regra criada");
      onSaved();
      onClose();
    } catch (err) {
      toastError(err, "Não foi possível salvar a regra");
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!rule) return;
    setBusy(true);
    try {
      await financeService.deleteRule(rule.id);
      toast("Regra excluída — dá para restaurar em “Mais”");
      onSaved();
      onClose();
    } catch (err) {
      toastError(err, "Não foi possível excluir a regra");
    } finally {
      setBusy(false);
    }
  }

  const checks = <T extends string>(legend: string, items: [T, string][], value: T[], set: (v: T[]) => void) =>
    items.length > 0 && (
      <fieldset className={styles.checkSet}>
        <legend>{legend}</legend>
        {items.map(([id, label]) => (
          <label key={id} className={form.check}>
            <input type="checkbox" checked={value.includes(id)} onChange={() => set(toggle(value, id))} />
            {label}
          </label>
        ))}
      </fieldset>
    );

  return (
    <Modal title={rule ? "Editar regra" : "Nova regra"} size="sheet" onClose={onClose}>
      <form
        className={form.form}
        onSubmit={(e) => {
          e.preventDefault();
          if (!problem) void save();
        }}
      >
        <div className={form.field}>
          <label className={form.label} htmlFor={`${uid}-name`}>Nome</label>
          <input id={`${uid}-name`} className={form.input} value={name} maxLength={80} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Dízimo, Sobra do mês" />
        </div>
        <div className={form.row}>
          <div className={form.field}>
            <label className={form.label} htmlFor={`${uid}-profile`}>Perfil</label>
            <select id={`${uid}-profile`} className={form.select} value={profileId} disabled={Boolean(rule)} onChange={(e) => { setProfileId(e.target.value); setCategoryIds([]); setAccountIds([]); setDrafts([EMPTY]); }}>
              {profiles.filter((p) => !p.archived).map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </div>
          <div className={form.field}>
            <label className={form.label} htmlFor={`${uid}-pos`}>Ordem</label>
            <select id={`${uid}-pos`} className={form.select} value={position} onChange={(e) => setPosition(Number(e.target.value))}>
              {Array.from({ length: Math.max(position, nextPosition) + 1 }, (_, i) => i + 1).map((n) => (
                <option key={n} value={n}>{n}ª</option>
              ))}
            </select>
          </div>
        </div>
        <div className={form.field}>
          <label className={form.label} htmlFor={`${uid}-when`}>Quando</label>
          <select id={`${uid}-when`} className={form.select} value={trigger} disabled={Boolean(rule)} onChange={(e) => setTrigger(e.target.value as RuleTrigger)}>
            <option value="on_receipt">Quando um recebimento é confirmado</option>
            <option value="month_close">No fechamento do mês</option>
          </select>
          <span className={form.hint}>
            {trigger === "month_close"
              ? "Calcula sobre o que sobrar no mês: recebido menos pago, pendências e regras anteriores."
              : "Calcula sobre o valor de cada entrada, quando ela é baixada."}
          </span>
        </div>

        <fieldset className={styles.scopeSet}>
          <legend>Calcular sobre (o que conta como entrada)</legend>
          <label className={form.check}>
            <input type="checkbox" checked={includeIncome} onChange={(e) => setIncludeIncome(e.target.checked)} />
            Receitas
          </label>
          {includeIncome &&
            checks("Só estas categorias de receita (nenhuma marcada = todas)", incomeCategories.map((c): [string, string] => [c.id, c.name]), categoryIds, setCategoryIds)}
          {checks("Transferências que entram", (Object.keys(TRANSFER_KIND_LABEL) as TransferKind[]).map((k): [TransferKind, string] => [k, TRANSFER_KIND_LABEL[k]]), kinds, setKinds)}
          <details className={styles.more}>
            <summary>Restringir por conta</summary>
            {checks("Só entradas nestas contas (nenhuma marcada = todas)", own.map((a): [string, string] => [a.id, a.name]), accountIds, setAccountIds)}
          </details>
        </fieldset>

        <div className={form.field}>
          <label className={form.label} htmlFor={`${uid}-source`}>Sai da conta</label>
          <select id={`${uid}-source`} className={form.select} value={sourceId} onChange={(e) => setSource(e.target.value)}>
            {own.length === 0 && <option value="">Nenhuma conta neste perfil</option>}
            {own.map((a) => (
              <option key={a.id} value={a.id}>{a.name}</option>
            ))}
          </select>
        </div>

        {drafts.map((d, i) => (
          <fieldset key={i} className={styles.destination}>
            <legend className="sr-only">Destino {i + 1}</legend>
            <div className={styles.destinationRow}>
              <div className={form.field}>
                <label className={form.label} htmlFor={`${uid}-target-${i}`}>Destino</label>
                <select id={`${uid}-target-${i}`} className={form.select} value={`${d.target}:${d.targetId}`} onChange={(e) => pickTarget(i, e.target.value)}>
                  <optgroup label="Separar para pagar">
                    <option value="category:">Despesa sem categoria</option>
                    {expenseCategories.map((c) => (
                      <option key={c.id} value={`category:${c.id}`}>Despesa em {c.name}</option>
                    ))}
                  </optgroup>
                  <optgroup label="Guardar">
                    {ownGoals.map((g) => (
                      <option key={g.id} value={`goal:${g.id}`}>Meta {g.name}</option>
                    ))}
                    {own.filter((a) => a.id !== sourceId).map((a) => (
                      <option key={a.id} value={`account:${a.id}`}>Conta {a.name}</option>
                    ))}
                  </optgroup>
                  {ownDebts.length > 0 && (
                    <optgroup label="Quitar dívida">
                      {ownDebts.map((x) => (
                        <option key={x.id} value={`debt:${x.id}`}>Dívida {x.name}</option>
                      ))}
                    </optgroup>
                  )}
                </select>
              </div>
              <div className={form.field}>
                <label className={form.label} htmlFor={`${uid}-mode-${i}`}>Tipo da parte</label>
                <select id={`${uid}-mode-${i}`} className={form.select} value={d.mode} onChange={(e) => change(i, { mode: e.target.value as Draft["mode"] })}>
                  <option value="percent">%</option>
                  <option value="fixed">R$ fixo</option>
                </select>
              </div>
              <div className={form.field}>
                <label className={form.label} htmlFor={`${uid}-part-${i}`}>Parte</label>
                {d.mode === "percent" ? (
                  <input id={`${uid}-part-${i}`} className={form.input} inputMode="decimal" value={d.percent} onChange={(e) => change(i, { percent: e.target.value })} placeholder="10%" />
                ) : (
                  <CurrencyInput id={`${uid}-part-${i}`} className={form.input} value={d.fixed} onChange={(v) => change(i, { fixed: v })} />
                )}
              </div>
            </div>
            {d.type === "expense" && (
              <div className={form.field}>
                <label className={form.label} htmlFor={`${uid}-desc-${i}`}>Descrição da conta a pagar (opcional)</label>
                <input id={`${uid}-desc-${i}`} className={form.input} value={d.description} maxLength={200} onChange={(e) => change(i, { description: e.target.value })} />
              </div>
            )}
            {drafts.length > 1 && (
              <Button type="button" onClick={() => setDrafts((list) => list.filter((_, x) => x !== i))} aria-label={`Remover destino ${i + 1}`}>
                Remover destino
              </Button>
            )}
          </fieldset>
        ))}
        <Button type="button" onClick={() => setDrafts((list) => [...list, EMPTY])}>+ Outro destino</Button>

        <p className={styles.notice} role="status">
          {percentTotal / 100}% distribuído
          {preview && simulation ? ` · ${monthName(simulation.month).toLowerCase()}: ${preview}` : ""}
        </p>

        <details className={styles.more}>
          <summary>Vigência</summary>
          <div className={form.row}>
            <div className={form.field}>
              <label className={form.label} htmlFor={`${uid}-from`}>Vale a partir de</label>
              <input id={`${uid}-from`} type="date" className={form.input} value={validFrom} onChange={(e) => setValidFrom(e.target.value)} />
            </div>
            <div className={form.field}>
              <label className={form.label} htmlFor={`${uid}-until`}>Até (opcional)</label>
              <input id={`${uid}-until`} type="date" className={form.input} value={validUntil} onChange={(e) => setValidUntil(e.target.value)} />
            </div>
          </div>
        </details>

        {problem && name !== "" && <p className={form.error} role="alert">{problem}</p>}
        {removing ? (
          <div className={styles.failure} role="alert">
            <p>Excluir esta regra? Propostas pendentes somem; o que já foi confirmado fica.</p>
            <span className={styles.rowActions}>
              <Button type="button" onClick={() => setRemoving(false)}>Cancelar</Button>
              <Button type="button" variant="danger" onClick={() => void remove()} disabled={busy}>Excluir regra</Button>
            </span>
          </div>
        ) : null}
        <div className={styles.sheetFoot}>
          {rule && !removing && (
            <Button type="button" variant="danger" onClick={() => setRemoving(true)}>Excluir</Button>
          )}
          <Button type="submit" variant="primary" disabled={busy || Boolean(problem)}>Salvar regra</Button>
        </div>
      </form>
    </Modal>
  );
}
