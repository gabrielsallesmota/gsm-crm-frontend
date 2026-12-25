import { useId, useState } from "react";
import type { EntryKind, FinAccount, FinCategory, FinProfile, FinScope } from "../../types/finance";
import { ACCOUNT_KIND_LABEL, SCOPE_LABEL } from "../../types/finance";
import { Button } from "../common/Button";
import { CurrencyInput } from "../common/CurrencyInput";
import { Modal } from "../common/Modal";
import { useAsyncResource } from "../../hooks/useAsyncResource";
import { useToast } from "../../hooks/useToast";
import { financeService } from "../../services/FinanceService";
import { formatCents } from "../../utils/finance";
import { NewAccountModal } from "./AccountForms";
import { AccountEditModal, CategoryEditModal } from "./EditModals";
import form from "../common/Form.module.css";
import styles from "./Finance.module.css";

/**
 * "Mais": cadastros (categorias, contas, cartões e perfis) e a lixeira. Arquivar esconde dos
 * formulários sem apagar o histórico, e dá para desarquivar. `categories` e `accounts` chegam COM as
 * arquivadas.
 */
export function CategoriesView({
  categories,
  accounts,
  profiles,
  profileId,
  version,
  onChanged,
}: {
  categories: FinCategory[];
  accounts: FinAccount[];
  profiles: FinProfile[];
  /** Perfil selecionado no topo; sem perfil = consolidado (mostra tudo). */
  profileId: string | undefined;
  version: number;
  onChanged: () => void;
}) {
  return (
    <div className={styles.cols}>
      <div>
        <CategoriesSection
          categories={categories.filter((c) => !profileId || c.profileId === profileId)}
          profiles={profiles}
          profileId={profileId}
          onChanged={onChanged}
        />
        <TrashSection profileId={profileId} version={version} onChanged={onChanged} />
      </div>
      <RecordsSection
        accounts={accounts.filter((a) => !profileId || a.profileId === profileId)}
        allAccounts={accounts}
        profiles={profiles}
        profileId={profileId}
        onChanged={onChanged}
      />
    </div>
  );
}

function CategoriesSection({
  categories,
  profiles,
  profileId,
  onChanged,
}: {
  categories: FinCategory[];
  profiles: FinProfile[];
  profileId: string | undefined;
  onChanged: () => void;
}) {
  const { toast, toastError } = useToast();
  const uid = useId();
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<FinCategory | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const names = new Map(profiles.map((p) => [p.id, p.name]));
  const active = categories.filter((c) => !c.archived);
  const archived = categories.filter((c) => c.archived);

  async function unarchive(c: FinCategory) {
    try {
      await financeService.updateCategory(c.id, { archived: false });
      toast("Categoria reativada");
      onChanged();
    } catch (err) {
      toastError(err, "Não foi possível atualizar a categoria");
    }
  }

  return (
    <section className={styles.panelPad} aria-labelledby={`${uid}-cats`}>
      <h2 id={`${uid}-cats`} className={styles.panelTitle}>Categorias</h2>
      {(["expense", "income"] as EntryKind[]).map((kind) => {
        const items = active.filter((c) => c.kind === kind);
        const title = kind === "expense" ? "Despesas" : "Receitas";
        return (
          <div key={kind}>
            <h3 className={styles.lineTitle}>{title}</h3>
            {items.length === 0 ? (
              <p className={styles.empty}>Nenhuma categoria.</p>
            ) : (
              <ul className={styles.lines} aria-label={`Categorias de ${title.toLowerCase()}`}>
                {items.map((c) => (
                  <li key={c.id} className={styles.line}>
                    <span className={styles.lineMain}>
                      <span className={styles.dot} style={{ background: c.color }} aria-hidden="true" />
                      {c.name}
                      <span className={styles.rowMeta}>
                        {!profileId ? ` · ${names.get(c.profileId) ?? "—"}` : ""}
                        {c.monthlyBudgetCents !== null ? ` · orçamento ${formatCents(c.monthlyBudgetCents)}/mês` : ""}
                      </span>
                    </span>
                    <Button onClick={() => setEditing(c)} aria-label={`Editar ${c.name}`}>Editar</Button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        );
      })}
      <div className={styles.rowActions} style={{ justifyContent: "flex-start" }}>
        <Button onClick={() => setCreating(true)}>+ Categoria</Button>
        {archived.length > 0 && (
          <Button onClick={() => setShowArchived((v) => !v)} aria-expanded={showArchived}>
            {showArchived ? "Ocultar arquivadas" : `Arquivadas (${archived.length})`}
          </Button>
        )}
      </div>
      {showArchived && (
        <ul className={styles.lines} aria-label="Categorias arquivadas">
          {archived.map((c) => (
            <li key={c.id} className={styles.line}>
              <span className={styles.lineMain}>
                {c.name} <span className={styles.rowMeta}>· {c.kind === "income" ? "receita" : "despesa"}</span>
              </span>
              <Button onClick={() => void unarchive(c)} aria-label={`Desarquivar ${c.name}`}>Desarquivar</Button>
            </li>
          ))}
        </ul>
      )}
      {creating && <NewCategoryModal profiles={profiles} profileId={profileId} onClose={() => setCreating(false)} onSaved={onChanged} />}
      {editing && <CategoryEditModal category={editing} onClose={() => setEditing(null)} onSaved={onChanged} />}
    </section>
  );
}

function NewCategoryModal({
  profiles,
  profileId,
  onClose,
  onSaved,
}: {
  profiles: FinProfile[];
  profileId: string | undefined;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { toast, toastError } = useToast();
  const uid = useId();
  const active = profiles.filter((p) => !p.archived);
  const [name, setName] = useState("");
  const [kind, setKind] = useState<EntryKind>("expense");
  const [picked, setPicked] = useState(profileId);
  const target = picked ?? active[0]?.id ?? "";
  const [color, setColor] = useState("#4aa3ff");
  const [budget, setBudget] = useState(0);
  const [busy, setBusy] = useState(false);

  async function create() {
    setBusy(true);
    try {
      await financeService.createCategory({
        name: name.trim(),
        kind,
        profileId: target,
        color,
        monthlyBudgetCents: kind === "expense" && budget > 0 ? Math.round(budget * 100) : null,
      });
      toast("Categoria criada");
      onSaved();
      onClose();
    } catch (err) {
      toastError(err, "Não foi possível criar a categoria");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title="Nova categoria" onClose={onClose}>
      <form
        className={form.form}
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim() && target) void create();
        }}
      >
        <div className={form.field}>
          <label className={form.label} htmlFor={`${uid}-name`}>Nome</label>
          <input id={`${uid}-name`} className={form.input} value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className={form.row}>
          <div className={form.field}>
            <label className={form.label} htmlFor={`${uid}-kind`}>Tipo</label>
            <select id={`${uid}-kind`} className={form.select} value={kind} onChange={(e) => setKind(e.target.value as EntryKind)}>
              <option value="expense">Despesa</option>
              <option value="income">Receita</option>
            </select>
          </div>
          <div className={form.field}>
            <label className={form.label} htmlFor={`${uid}-profile`}>Perfil</label>
            <select id={`${uid}-profile`} className={form.select} value={target} onChange={(e) => setPicked(e.target.value)}>
              {active.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </div>
        </div>
        {kind === "expense" && (
          <div className={form.field}>
            <label className={form.label} htmlFor={`${uid}-budget`}>Orçamento mensal</label>
            <CurrencyInput id={`${uid}-budget`} className={form.input} value={budget} onChange={setBudget} />
          </div>
        )}
        <div className={form.field}>
          <label className={form.label} htmlFor={`${uid}-color`}>Cor</label>
          <input id={`${uid}-color`} className={styles.swatch} type="color" value={color} onChange={(e) => setColor(e.target.value)} />
        </div>
        <div className={form.actions}>
          <Button type="button" onClick={onClose} disabled={busy}>Cancelar</Button>
          <Button type="submit" variant="primary" disabled={busy || !name.trim() || !target}>Adicionar</Button>
        </div>
      </form>
    </Modal>
  );
}

/** Contas, cartões e perfis. */
function RecordsSection({
  accounts,
  allAccounts,
  profiles,
  profileId,
  onChanged,
}: {
  accounts: FinAccount[];
  allAccounts: FinAccount[];
  profiles: FinProfile[];
  profileId: string | undefined;
  onChanged: () => void;
}) {
  const { toast, toastError } = useToast();
  const uid = useId();
  const [editing, setEditing] = useState<FinAccount | null>(null);
  const [profileModal, setProfileModal] = useState<FinProfile | "new" | null>(null);
  const [creating, setCreating] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const names = new Map(profiles.map((p) => [p.id, p.name]));
  const active = accounts.filter((a) => !a.archived);
  const archived = accounts.filter((a) => a.archived);

  async function unarchive(a: FinAccount) {
    try {
      await financeService.updateAccount(a.id, { archived: false });
      toast("Conta reativada");
      onChanged();
    } catch (err) {
      toastError(err, "Não foi possível atualizar a conta");
    }
  }

  const line = (a: FinAccount) => (
    <span className={styles.lineMain}>
      {a.name}
      <span className={styles.rowMeta}>
        {" "}· {ACCOUNT_KIND_LABEL[a.kind]} · {names.get(a.profileId) ?? "—"}
        {a.kind === "cartao" && a.closingDay ? ` · fecha dia ${a.closingDay}, vence dia ${a.dueDay}` : ""}
      </span>
    </span>
  );

  return (
    <section className={styles.panelPad} aria-labelledby={`${uid}-accs`}>
      <h2 id={`${uid}-accs`} className={styles.panelTitle}>Contas, cartões e perfis</h2>
      {active.length === 0 ? (
        <p className={styles.empty}>Nenhuma conta ainda. Contas separam o que é da empresa e o que é pessoal.</p>
      ) : (
        <ul className={styles.lines} aria-label="Contas e cartões">
          {active.map((a) => (
            <li key={a.id} className={styles.line}>
              {line(a)}
              <Button onClick={() => setEditing(a)} aria-label={`Editar ${a.name}`}>Editar</Button>
            </li>
          ))}
        </ul>
      )}
      <ul className={styles.lines} aria-label="Perfis">
        {profiles.map((p) => (
          <li key={p.id} className={styles.line}>
            <span className={styles.lineMain}>
              Perfil {p.name}
              <span className={styles.rowMeta}>
                {" "}· {p.kind.toUpperCase()}
                {p.archived ? " · arquivado" : ""}
                {p.kind === "pj" && p.taxProvisionBps !== null
                  ? ` · provisão gerencial de impostos ${(p.taxProvisionBps / 100).toLocaleString("pt-BR")}%`
                  : ""}
              </span>
            </span>
            <Button onClick={() => setProfileModal(p)} aria-label={`Editar perfil ${p.name}`}>Editar</Button>
          </li>
        ))}
      </ul>
      <div className={styles.rowActions} style={{ justifyContent: "flex-start" }}>
        <Button onClick={() => setCreating(true)}>+ Conta ou cartão</Button>
        <Button onClick={() => setProfileModal("new")}>+ Perfil</Button>
        {archived.length > 0 && (
          <Button onClick={() => setShowArchived((v) => !v)} aria-expanded={showArchived}>
            {showArchived ? "Ocultar arquivadas" : `Arquivadas (${archived.length})`}
          </Button>
        )}
      </div>
      {showArchived && (
        <ul className={styles.lines} aria-label="Contas arquivadas">
          {archived.map((a) => (
            <li key={a.id} className={styles.line}>
              {line(a)}
              <Button onClick={() => void unarchive(a)} aria-label={`Desarquivar ${a.name}`}>Desarquivar</Button>
            </li>
          ))}
        </ul>
      )}
      {creating && (
        <NewAccountModal profiles={profiles} accounts={allAccounts} defaultProfileId={profileId} onClose={() => setCreating(false)} onSaved={onChanged} />
      )}
      {editing && <AccountEditModal account={editing} onClose={() => setEditing(null)} onSaved={onChanged} />}
      {profileModal && (
        <ProfileModal profile={profileModal === "new" ? null : profileModal} onClose={() => setProfileModal(null)} onSaved={onChanged} />
      )}
    </section>
  );
}

/** Perfis: criar (ex.: outra empresa), renomear, provisão de impostos (PJ) e arquivar. */
function ProfileModal({
  profile,
  onClose,
  onSaved,
}: {
  profile: FinProfile | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { toast, toastError } = useToast();
  const uid = useId();
  const [name, setName] = useState(profile?.name ?? "");
  const [kind, setKind] = useState<FinScope>(profile?.kind ?? "pj");
  const startTax = profile?.taxProvisionBps == null ? "" : String(profile.taxProvisionBps / 100).replace(".", ",");
  const [tax, setTax] = useState(startTax);
  const [busy, setBusy] = useState(false);
  const percent = tax.trim() === "" ? null : Number(tax.trim().replace(",", "."));
  const taxOk = percent === null || (Number.isFinite(percent) && percent >= 0 && percent <= 100);

  async function run(action: () => Promise<unknown>, ok: string) {
    setBusy(true);
    try {
      await action();
      toast(ok);
      onSaved();
      onClose();
    } catch (err) {
      toastError(err, profile ? "Não foi possível atualizar o perfil" : "Não foi possível criar o perfil");
    } finally {
      setBusy(false);
    }
  }

  function save() {
    if (!name.trim() || !taxOk) return;
    if (!profile) {
      void run(() => financeService.createProfile({ name: name.trim(), kind }), "Perfil criado");
      return;
    }
    void run(
      () =>
        financeService.updateProfile(profile.id, {
          ...(name.trim() !== profile.name ? { name: name.trim() } : {}),
          ...(tax !== startTax ? { taxProvisionBps: percent === null ? null : Math.round(percent * 100) } : {}),
        }),
      "Perfil atualizado",
    );
  }

  return (
    <Modal title={profile ? `Perfil ${profile.name}` : "Novo perfil"} onClose={onClose}>
      <form
        className={form.form}
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <div className={form.field}>
          <label className={form.label} htmlFor={`${uid}-name`}>Nome</label>
          <input id={`${uid}-name`} className={form.input} value={name} maxLength={80} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Outra empresa" />
        </div>
        {!profile && (
          <div className={form.field}>
            <label className={form.label} htmlFor={`${uid}-kind`}>Tipo</label>
            <select id={`${uid}-kind`} className={form.select} value={kind} onChange={(e) => setKind(e.target.value as FinScope)}>
              <option value="pj">{SCOPE_LABEL.pj}</option>
              <option value="pf">{SCOPE_LABEL.pf}</option>
            </select>
          </div>
        )}
        {profile?.kind === "pj" && (
          <div className={form.field}>
            <label className={form.label} htmlFor={`${uid}-tax`}>Provisão de impostos sobre a receita (%)</label>
            <input id={`${uid}-tax`} className={form.input} inputMode="decimal" value={tax} aria-invalid={!taxOk} onChange={(e) => setTax(e.target.value)} />
            <span className={form.hint}>Provisão GERENCIAL, não é apuração fiscal. Deixe vazio para desligar.</span>
          </div>
        )}
        <div className={form.actions}>
          {profile && (
            <Button
              type="button"
              disabled={busy}
              onClick={() =>
                void run(
                  () => financeService.updateProfile(profile.id, { archived: !profile.archived }),
                  profile.archived ? "Perfil reativado" : "Perfil arquivado",
                )
              }
            >
              {profile.archived ? "Desarquivar" : "Arquivar"}
            </Button>
          )}
          <Button type="button" onClick={onClose} disabled={busy}>Cancelar</Button>
          <Button type="submit" variant="primary" disabled={busy || !name.trim() || !taxOk}>
            {profile ? "Salvar" : "Adicionar perfil"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

interface TrashItem {
  id: string;
  label: string;
  restore: () => Promise<unknown>;
}

/** Lixeira: lançamentos, transferências, regras e dívidas excluídos. */
function TrashSection({
  profileId,
  version,
  onChanged,
}: {
  profileId: string | undefined;
  version: number;
  onChanged: () => void;
}) {
  const { toast, toastError } = useToast();
  const uid = useId();
  const trash = useAsyncResource(async () => {
    const [entries, transfers, rules, debts] = await Promise.all([
      financeService.listEntries({ trash: true, ...(profileId ? { profileId } : {}), pageSize: 100 }),
      financeService.listTransfers({ trash: true, ...(profileId ? { profileId } : {}) }),
      // Regras e dívidas são complementares: se falharem, a lixeira dos lançamentos continua.
      financeService.listRules(profileId, true).catch(() => []),
      financeService.listDebts(profileId, true, true).catch(() => []),
    ]);
    const items: TrashItem[] = [
      ...entries.items.map((e) => ({ id: e.id, label: `${e.description} · ${formatCents(e.amountCents)}`, restore: () => financeService.restoreEntry(e.id) })),
      ...transfers.map((t) => ({ id: t.id, label: `Transferência ${t.description} · ${formatCents(t.amountCents)}`, restore: () => financeService.restoreTransfer(t.id) })),
      ...rules.map((r) => ({ id: r.id, label: `Regra ${r.name}`, restore: () => financeService.restoreRule(r.id) })),
      ...debts.map((d) => ({ id: d.id, label: `Dívida ${d.name} · ${formatCents(d.balanceCents)}`, restore: () => financeService.restoreDebt(d.id) })),
    ];
    return items;
  }, [profileId, version]);

  async function restore(item: TrashItem) {
    try {
      await item.restore();
      toast("Restaurado");
      trash.reload();
      onChanged();
    } catch (err) {
      toastError(err, "Não foi possível restaurar");
    }
  }

  return (
    <section className={styles.panelPad} aria-labelledby={`${uid}-trash`}>
      <h2 id={`${uid}-trash`} className={styles.panelTitle}>Lixeira</h2>
      {trash.error ? (
        <p className={styles.empty}>Não foi possível carregar a lixeira.</p>
      ) : !trash.data ? (
        <p className={styles.empty}>Carregando…</p>
      ) : trash.data.length === 0 ? (
        <p className={styles.empty}>A lixeira está vazia.</p>
      ) : (
        <ul className={styles.lines} aria-label="Lixeira">
          {trash.data.map((item) => (
            <li key={item.id} className={styles.line}>
              <span className={styles.lineMain}>{item.label}</span>
              <Button onClick={() => void restore(item)} aria-label={`Restaurar ${item.label}`}>Restaurar</Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
