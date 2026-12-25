import { useId, useState } from "react";
import type {
  ApplyScope,
  Frequency,
  EntryKind,
  FinAccount,
  FinCategory,
  FinEntry,
  FinProfile,
} from "../../types/finance";
import { Button } from "../common/Button";
import { CurrencyInput } from "../common/CurrencyInput";
import { Modal } from "../common/Modal";
import { TransferFields } from "./TransferForm";
import styles from "./Finance.module.css";
import { useToast } from "../../hooks/useToast";
import { financeService } from "../../services/FinanceService";
import { categoryFits, purchaseDueDate, validateEntryDraft, todayIso } from "../../utils/finance";
import { fmtDate } from "../../utils/renewal";
import form from "../common/Form.module.css";

const METHODS = ["", "PIX", "Cartão de crédito", "Cartão de débito", "Boleto", "Transferência", "Dinheiro"];

const SCOPES: [ApplyScope, string][] = [
  ["this", "Só esta"],
  ["future", "Esta e as próximas"],
  ["all", "Todas da série"],
];

type Mode = EntryKind | "transfer";
type Repeat = "once" | "months" | "recurring";

/**
 * Painel de lançamento: novo (despesa, receita ou transferência) ou edição. Criar aceita parcelas,
 * repetição mensal e recorrência; editar uma série pergunta onde aplicar, na própria tela.
 */
export function EntryFormModal({
  entry,
  template,
  categories,
  accounts,
  profiles,
  defaults,
  onClose,
  onSaved,
  onPay,
  onUnpay,
  onDelete,
  onDuplicate,
}: {
  entry: FinEntry | null;
  /** Duplicar: começa um lançamento novo com os dados deste. */
  template?: FinEntry | undefined;
  categories: FinCategory[];
  accounts: FinAccount[];
  profiles: FinProfile[];
  defaults?: { profileId?: string; kind?: EntryKind; accountId?: string };
  onClose: () => void;
  onSaved: () => void;
  /** Ações da edição; sem handler o botão não aparece. */
  onPay?: (() => void) | undefined;
  onUnpay?: (() => void) | undefined;
  onDelete?: (() => void) | undefined;
  onDuplicate?: (() => void) | undefined;
}) {
  const { toast, toastError } = useToast();
  const uid = useId();
  const source = entry ?? template;
  const activeProfiles = profiles.filter((p) => !p.archived);
  const fallbackProfile = (activeProfiles.find((p) => p.kind === "pj") ?? activeProfiles[0])?.id ?? "";
  const startProfile = source?.profileId ?? defaults?.profileId ?? fallbackProfile;
  const firstAccount = accounts.find((a) => !a.archived && a.kind !== "cartao" && a.profileId === startProfile);
  const preset = defaults?.accountId ? accounts.find((a) => a.id === defaults.accountId) : undefined;

  const [mode, setMode] = useState<Mode>(source?.kind ?? defaults?.kind ?? "expense");
  const kind: EntryKind = mode === "transfer" ? "expense" : mode;
  const [pickedAccount, setAccountId] = useState<string | undefined>(
    source ? (source.accountId ?? "") : preset?.id,
  );
  // As contas podem chegar depois da abertura: sem escolha explícita vale a primeira do perfil.
  const accountId = pickedAccount ?? firstAccount?.id ?? "";
  const account = accounts.find((a) => a.id === accountId);
  const [pickedProfile, setProfileId] = useState<string | undefined>(undefined);
  // O perfil segue a conta; só sem conta é que se escolhe o perfil.
  const profileId = entry?.profileId ?? account?.profileId ?? pickedProfile ?? startProfile;
  const [description, setDescription] = useState(source?.description ?? "");
  const [amount, setAmount] = useState(source ? source.amountCents / 100 : 0);
  const [entryDate, setEntryDate] = useState(entry?.entryDate ?? todayIso());
  const [dueDate, setDueDate] = useState(entry?.dueDate ?? "");
  const [paid, setPaid] = useState(entry ? entry.paidAt !== null : false);
  const [paidAt, setPaidAt] = useState(entry?.paidAt ?? todayIso());
  const [categoryId, setCategoryId] = useState(source?.categoryId ?? "");
  const [method, setMethod] = useState(source?.paymentMethod ?? "");
  const [notes, setNotes] = useState(source?.notes ?? "");
  const [tagsText, setTagsText] = useState((source?.tags ?? []).join(", "));
  const [repeatMode, setRepeatMode] = useState<Repeat>("once");
  const [frequency, setFrequency] = useState<Frequency>("monthly");
  const [recurrenceEnd, setRecurrenceEnd] = useState("");
  const [needsApproval, setNeedsApproval] = useState(false);
  const [client, setClient] = useState(source?.client ?? "");
  const [project, setProject] = useState(source?.project ?? "");
  const [repeat, setRepeat] = useState(3);
  const [apply, setApply] = useState<ApplyScope>("this");
  // Edição: mudar a repetição ("" = não mexer).
  const [newRepeat, setNewRepeat] = useState<"" | "none" | Frequency>("");
  const [saving, setSaving] = useState(false);

  const fitting = categories.filter((c) => categoryFits(c, kind, profileId));
  const usable = accounts.filter(
    (a) =>
      !a.archived &&
      (entry ? a.profileId === entry.profileId : !defaults?.profileId || a.profileId === defaults.profileId) &&
      (kind === "expense" || a.kind !== "cartao"),
  );
  const card = account?.kind === "cartao" ? account : undefined;
  const cardDue =
    card && card.closingDay && card.dueDay && entryDate && !dueDate
      ? purchaseDueDate(entryDate, card.closingDay, card.dueDay)
      : null;
  const isPaid = paid && !card; // compra no cartão: quem dá a baixa é a fatura
  const problem = validateEntryDraft({ description, amount, entryDate, dueDate, paid: isPaid, paidAt });
  const income = kind === "income";

  function pickMode(next: Mode) {
    setMode(next);
    setCategoryId("");
    if (next === "income" && card) setAccountId(""); // cartão só recebe compras
  }

  function pickAccount(id: string) {
    if (accounts.find((a) => a.id === id)?.profileId !== account?.profileId) setCategoryId("");
    setAccountId(id);
  }

  async function submit(another = false) {
    if (problem) return;
    setSaving(true);
    try {
      const base = {
        kind,
        profileId,
        amountCents: Math.round(amount * 100),
        description: description.trim(),
        entryDate,
        categoryId: categoryId || null,
        accountId: accountId || null,
        dueDate: dueDate || null,
        paidAt: isPaid ? paidAt : null,
        paymentMethod: method,
        notes,
        tags: tagsText.split(",").map((t) => t.trim()).filter(Boolean),
        client: client.trim(),
        project: project.trim(),
      };
      if (entry) {
        const updated = await financeService.updateEntry(entry.id, base, apply);
        if (newRepeat) {
          await financeService.setRecurrence(
            entry.id,
            newRepeat === "none" ? null : { frequency: newRepeat, mode: "auto" },
          );
        }
        toast(
          updated.affected && updated.affected > 1
            ? `${updated.affected} lançamentos atualizados`
            : "Lançamento atualizado",
        );
      } else {
        const created = await financeService.createEntries({
          ...base,
          repeatMonths: repeatMode === "months" ? repeat : 1,
          ...(repeatMode === "recurring"
            ? {
                recurrence: {
                  frequency,
                  ...(recurrenceEnd ? { endDate: recurrenceEnd } : {}),
                  mode: needsApproval ? ("manual" as const) : ("auto" as const),
                },
              }
            : {}),
        });
        toast(
          repeatMode === "recurring"
            ? "Recorrência criada — as próximas ocorrências são geradas sozinhas"
            : created.length > 1
              ? `${created.length} lançamentos criados`
              : "Lançamento criado",
        );
      }
      onSaved();
      if (another) {
        setDescription("");
        setAmount(0);
        setNotes("");
      } else onClose();
    } catch (err) {
      toastError(err, "Não foi possível salvar o lançamento");
    } finally {
      setSaving(false);
    }
  }

  const title = entry ? (entry.kind === "income" ? "Editar receita" : "Editar despesa") : "Novo lançamento";

  const paidFields = !card && (
    <>
      <label className={form.check}>
        <input type="checkbox" checked={paid} onChange={(e) => setPaid(e.target.checked)} />
        {income ? "Já foi recebido" : "Já está pago"}
      </label>
      {paid && (
        <div className={form.field}>
          <label className={form.label} htmlFor={`${uid}-paidat`}>
            {income ? "Data do recebimento" : "Data do pagamento"}
          </label>
          <input id={`${uid}-paidat`} className={form.input} type="date" value={paidAt} onChange={(e) => setPaidAt(e.target.value)} />
        </div>
      )}
    </>
  );

  const dateField = (
    <div className={form.field}>
      <label className={form.label} htmlFor={`${uid}-date`}>{entry ? "Data (competência)" : "Data"}</label>
      <input id={`${uid}-date`} className={form.input} type="date" value={entryDate} onChange={(e) => setEntryDate(e.target.value)} />
    </div>
  );
  const dueField = (
    <div className={form.field}>
      <label className={form.label} htmlFor={`${uid}-due`}>Vencimento</label>
      <input id={`${uid}-due`} className={form.input} type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
    </div>
  );
  const amountField = (
    <div className={form.field}>
      <label className={form.label} htmlFor={`${uid}-amount`}>{card && repeatMode === "months" ? "Valor de cada parcela" : "Valor"}</label>
      <CurrencyInput id={`${uid}-amount`} className={form.input} value={amount} onChange={setAmount} />
    </div>
  );
  const descField = (
    <div className={form.field}>
      <label className={form.label} htmlFor={`${uid}-desc`}>Descrição</label>
      <input id={`${uid}-desc`} className={form.input} maxLength={200} value={description} onChange={(e) => setDescription(e.target.value)} />
    </div>
  );
  const categoryField = (
    <div className={form.field}>
      <label className={form.label} htmlFor={`${uid}-cat`}>Categoria</label>
      <select id={`${uid}-cat`} className={form.select} value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
        <option value="">Escolha</option>
        {fitting.map((c) => (
          <option key={c.id} value={c.id}>{c.name}</option>
        ))}
      </select>
    </div>
  );
  const accountField = (
    <div className={form.field}>
      <label className={form.label} htmlFor={`${uid}-acc`}>{entry ? "Conta" : "Conta ou cartão"}</label>
      <select id={`${uid}-acc`} className={form.select} value={accountId} onChange={(e) => pickAccount(e.target.value)}>
        <option value="">Sem conta</option>
        {activeProfiles.map((p) => {
          const own = usable.filter((a) => a.profileId === p.id);
          return own.length === 0 ? null : (
            <optgroup key={p.id} label={p.name}>
              {own.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                  {a.kind === "cartao" ? " (cartão)" : ""}
                </option>
              ))}
            </optgroup>
          );
        })}
      </select>
    </div>
  );
  const notesField = (
    <div className={form.field}>
      <label className={form.label} htmlFor={`${uid}-notes`}>Observações</label>
      <textarea id={`${uid}-notes`} className={form.textarea} rows={2} maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)} />
    </div>
  );
  const extraFields = (
    <>
      <div className={form.field}>
        <label className={form.label} htmlFor={`${uid}-method`}>Forma de pagamento</label>
        <select id={`${uid}-method`} className={form.select} value={method} onChange={(e) => setMethod(e.target.value)}>
          {METHODS.map((m) => (
            <option key={m} value={m}>{m || "—"}</option>
          ))}
        </select>
      </div>
      {profiles.find((p) => p.id === profileId)?.kind === "pj" && (
        <div className={form.row}>
          <div className={form.field}>
            <label className={form.label} htmlFor={`${uid}-client`}>Cliente (opcional)</label>
            <input id={`${uid}-client`} className={form.input} maxLength={80} value={client} onChange={(e) => setClient(e.target.value)} />
          </div>
          <div className={form.field}>
            <label className={form.label} htmlFor={`${uid}-project`}>Projeto (opcional)</label>
            <input id={`${uid}-project`} className={form.input} maxLength={80} value={project} onChange={(e) => setProject(e.target.value)} />
          </div>
        </div>
      )}
      <div className={form.field}>
        <label className={form.label} htmlFor={`${uid}-tags`}>Tags</label>
        <input id={`${uid}-tags`} className={form.input} maxLength={200} value={tagsText} onChange={(e) => setTagsText(e.target.value)} placeholder="Ex.: viagem, reembolsável (separe por vírgula)" />
      </div>
    </>
  );
  const messages = (
    <>
      {cardDue && (
        <p className={form.hint}>
          Cartão {card?.name}: esta compra entra na fatura que vence em {fmtDate(cardDue)}.
        </p>
      )}
      {problem && (description !== "" || amount > 0 || Boolean(entry)) && (
        <p className={form.error} role="alert">{problem}</p>
      )}
    </>
  );

  return (
    <Modal title={title} size="sheet" onClose={onClose}>
      <div className={form.form}>
        {!entry && (
          <fieldset className={styles.choice}>
            <legend className="sr-only">Tipo de lançamento</legend>
            {(
              [
                ["expense", "Despesa"],
                ["income", "Receita"],
                ["transfer", "Transferência"],
              ] as [Mode, string][]
            ).map(([value, label]) => (
              <label key={value} className={mode === value ? `${styles.choiceItem} ${styles.choiceOn}` : styles.choiceItem}>
                <input type="radio" name={`${uid}-mode`} value={value} checked={mode === value} onChange={() => pickMode(value)} />
                {label}
              </label>
            ))}
          </fieldset>
        )}

        {mode === "transfer" ? (
          <>
            <p className={form.hint}>Transferência não entra em receitas nem despesas.</p>
            <TransferFields
              accounts={accounts.filter((a) => !a.archived && a.kind !== "cartao")}
              profiles={profiles}
              onClose={onClose}
              onSaved={onSaved}
            />
          </>
        ) : entry ? (
          <>
            {entry.paidAt
              ? onUnpay && (
                  <Button onClick={onUnpay}>Estornar baixa (voltar para pendente)</Button>
                )
              : onPay && (
                  <Button variant="primary" onClick={onPay}>
                    {income ? "Marcar como recebida" : "Marcar como paga"}
                  </Button>
                )}
            {descField}
            <div className={form.row}>{amountField}{dueField}</div>
            <div className={form.row}>{dateField}{categoryField}</div>
            {accountField}
            {notesField}
            <details className={styles.more}>
              <summary>Mais opções</summary>
              <div className={form.form}>
                <p className={form.hint}>Perfil: {profiles.find((p) => p.id === entry.profileId)?.name ?? "—"} (não muda).</p>
                <div className={form.field}>
                  <label className={form.label} htmlFor={`${uid}-kind`}>Tipo</label>
                  <select id={`${uid}-kind`} className={form.select} value={kind} onChange={(e) => pickMode(e.target.value as EntryKind)}>
                    <option value="expense">Despesa</option>
                    <option value="income">Receita</option>
                  </select>
                </div>
                {paidFields}
                {!entry.installmentNo && (
                  <div className={form.field}>
                    <label className={form.label} htmlFor={`${uid}-newrepeat`}>Repetição</label>
                    <select id={`${uid}-newrepeat`} className={form.select} value={newRepeat} onChange={(e) => setNewRepeat(e.target.value as "" | "none" | Frequency)}>
                      <option value="">{entry.recurrenceId ? "Manter como está" : "Não repete"}</option>
                      {entry.recurrenceId && <option value="none">Parar de repetir</option>}
                      <option value="weekly">Toda semana</option>
                      <option value="biweekly">A cada 15 dias</option>
                      <option value="monthly">Todo mês</option>
                      <option value="yearly">Todo ano</option>
                    </select>
                    {newRepeat && <span className={form.hint}>A nova repetição vale deste lançamento em diante.</span>}
                  </div>
                )}
                {extraFields}
              </div>
            </details>
            {entry.recurrenceId && (
              <>
                <p className={form.hint}>Faz parte de uma série{entry.isFixed ? " que se repete" : ""}. Datas e baixa valem só para este.</p>
                <fieldset className={styles.scopeSet}>
                  <legend>Aplicar a alteração em</legend>
                  {SCOPES.map(([value, label]) => (
                    <label key={value}>
                      <input type="radio" name={`${uid}-apply`} value={value} checked={apply === value} onChange={() => setApply(value)} />
                      {label}
                    </label>
                  ))}
                </fieldset>
              </>
            )}
            {messages}
            <div className={styles.sheetFoot}>
              {onDelete && <Button variant="danger" onClick={onDelete} disabled={saving}>Excluir</Button>}
              {onDuplicate && <Button onClick={onDuplicate} disabled={saving}>Duplicar</Button>}
              <Button variant="primary" onClick={() => void submit()} disabled={saving || Boolean(problem)}>
                {saving ? "Salvando…" : "Salvar"}
              </Button>
            </div>
          </>
        ) : (
          <>
            {amountField}
            {descField}
            <div className={form.row}>{dateField}{categoryField}</div>
            {accountField}
            <div className={form.row}>
              <div className={form.field}>
                <label className={form.label} htmlFor={`${uid}-repeat`}>Forma</label>
                <select id={`${uid}-repeat`} className={form.select} value={repeatMode} onChange={(e) => setRepeatMode(e.target.value as Repeat)}>
                  <option value="once">{card ? "À vista" : "Só uma vez"}</option>
                  <option value="months">{card ? "Parcelado" : "Mensal, por alguns meses"}</option>
                  <option value="recurring">{card ? "Recorrente (assinatura no cartão)" : "Recorrente (sem fim ou até uma data)"}</option>
                </select>
              </div>
              {repeatMode === "months" && (
                <div className={form.field}>
                  <label className={form.label} htmlFor={`${uid}-times`}>{card ? "Parcelas" : "Meses"}</label>
                  <input
                    id={`${uid}-times`}
                    className={form.input}
                    type="number"
                    min={2}
                    max={60}
                    value={repeat}
                    onChange={(e) => setRepeat(Math.min(60, Math.max(2, Number(e.target.value) || 2)))}
                  />
                </div>
              )}
              {repeatMode === "recurring" && (
                <div className={form.field}>
                  <label className={form.label} htmlFor={`${uid}-freq`}>Frequência</label>
                  <select id={`${uid}-freq`} className={form.select} value={frequency} onChange={(e) => setFrequency(e.target.value as Frequency)}>
                    <option value="weekly">Toda semana</option>
                    <option value="biweekly">A cada 15 dias</option>
                    <option value="monthly">Todo mês</option>
                    <option value="yearly">Todo ano</option>
                  </select>
                </div>
              )}
            </div>
            {repeatMode === "recurring" && (
              <>
                <div className={form.field}>
                  <label className={form.label} htmlFor={`${uid}-rend`}>Até (opcional)</label>
                  <input id={`${uid}-rend`} className={form.input} type="date" value={recurrenceEnd} min={entryDate} onChange={(e) => setRecurrenceEnd(e.target.value)} />
                </div>
                <label className={form.check}>
                  <input type="checkbox" checked={needsApproval} onChange={(e) => setNeedsApproval(e.target.checked)} />
                  Pedir aprovação a cada ocorrência
                </label>
                <p className={form.hint}>
                  As ocorrências nascem sozinhas (gerar não é pagar). Para parar, encerre em Planejamento ou exclua “este e os próximos”.
                </p>
              </>
            )}
            {paidFields}
            <details className={styles.more}>
              <summary>Mais opções</summary>
              <div className={form.form}>
                {!account && (
                  <div className={form.field}>
                    <label className={form.label} htmlFor={`${uid}-profile`}>Perfil</label>
                    <select
                      id={`${uid}-profile`}
                      className={form.select}
                      value={profileId}
                      onChange={(e) => {
                        setProfileId(e.target.value);
                        setCategoryId("");
                        setAccountId("");
                      }}
                    >
                      {activeProfiles.map((p) => (
                        <option key={p.id} value={p.id}>{p.name}</option>
                      ))}
                    </select>
                  </div>
                )}
                {dueField}
                {extraFields}
                {notesField}
              </div>
            </details>
            {messages}
            <div className={styles.sheetFoot}>
              <Button onClick={() => void submit(true)} disabled={saving || Boolean(problem)}>
                Salvar e lançar outro
              </Button>
              <Button variant="primary" onClick={() => void submit()} disabled={saving || Boolean(problem)}>
                {saving ? "Salvando…" : "Salvar"}
              </Button>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
