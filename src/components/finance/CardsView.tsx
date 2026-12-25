import { useId, useState } from "react";
import type {
  CardOverview,
  FinAccount,
  FinCategory,
  FinEntry,
  FinProfile,
  InvoiceSummary,
} from "../../types/finance";
import { Button } from "../common/Button";
import { ConfirmDialog } from "../common/ConfirmDialog";
import { CurrencyInput } from "../common/CurrencyInput";
import { EmptyState } from "../common/EmptyState";
import { Modal } from "../common/Modal";
import { SkeletonRows } from "../common/Skeleton";
import { useAsyncResource } from "../../hooks/useAsyncResource";
import { useToast } from "../../hooks/useToast";
import { financeService } from "../../services/FinanceService";
import { barRatio, formatCents, limitUsage, monthTitle, shiftMonth, todayIso } from "../../utils/finance";
import { dayMonth, daysBetween, monthName } from "../../utils/financeMonth";
import { fmtDate } from "../../utils/renewal";
import { AccountEditModal } from "./EditModals";
import { EntrySheets } from "./EntrySheets";
import { InvoicePaySheet } from "./InvoicePaySheet";
import form from "../common/Form.module.css";
import styles from "./Finance.module.css";

/** "Fechada · vence em 2 dias". */
function invoiceState(i: InvoiceSummary): [string, string] {
  const days = daysBetween(todayIso(), i.dueDate);
  const when = days === 0 ? "vence hoje" : days === 1 ? "vence amanhã" : days > 1 ? `vence em ${days} dias` : `venceu há ${-days} dias`;
  if (i.status === "paid") return [i.paidOn ? `Paga em ${dayMonth(i.paidOn)}` : "Paga", styles.badgeOk!];
  if (i.status === "overdue") return [`Atrasada · ${when}`, styles.badgeDanger!];
  if (i.status === "empty") return ["Sem compras", styles.badgeWarn!];
  if (i.status === "open") return [`Aberta · fecha em ${dayMonth(i.closingDate)}`, styles.badgeWarn!];
  return [`${i.status === "partial" ? "Paga em parte" : "Fechada"} · ${when}`, styles.badgeWarn!];
}

/**
 * Cartões de crédito: a fatura do mês com as compras, o limite, os pagamentos e o histórico. Pagar a
 * fatura só dá baixa nos itens — a despesa já conta na data da compra, nada é contado duas vezes.
 */
export function CardsView({
  profileId,
  version,
  categories,
  accounts,
  profiles,
  onChanged,
  onNewPurchase,
}: {
  profileId: string | undefined;
  version: number;
  categories: FinCategory[];
  accounts: FinAccount[];
  profiles: FinProfile[];
  onChanged: () => void;
  onNewPurchase: (accountId: string) => void;
}) {
  const cards = useAsyncResource(() => financeService.listCards(), [version]);
  const visible = (cards.data ?? []).filter((c) => !profileId || c.account.profileId === profileId);

  if (cards.error) {
    return (
      <EmptyState
        title="Não foi possível carregar os cartões"
        message={cards.error.message}
        actions={[{ label: "Tentar de novo", onClick: cards.reload }]}
      />
    );
  }
  if (!cards.data) return <SkeletonRows rows={3} label="Carregando os cartões" />;
  if (visible.length === 0) {
    return (
      <p className={styles.empty} style={{ marginTop: 14 }}>
        Nenhum cartão {profileId ? "neste perfil " : ""}cadastrado. Cadastre o cartão com o dia de fechamento e de
        vencimento para acompanhar fatura, limite e parcelas.
      </p>
    );
  }
  return (
    <>
      {visible.map((card) => (
        <CardPanel
          key={card.account.id}
          card={card}
          version={version}
          categories={categories}
          accounts={accounts}
          profiles={profiles}
          onChanged={onChanged}
          onNewPurchase={() => onNewPurchase(card.account.id)}
        />
      ))}
    </>
  );
}

function CardPanel({
  card,
  version,
  categories,
  accounts,
  profiles,
  onChanged,
  onNewPurchase,
}: {
  card: CardOverview;
  version: number;
  categories: FinCategory[];
  accounts: FinAccount[];
  profiles: FinProfile[];
  onChanged: () => void;
  onNewPurchase: () => void;
}) {
  const { toast, toastError } = useToast();
  const [picked, setRef] = useState<string | null>(null);
  const ref = picked ?? card.current.ref;
  const invoices = useAsyncResource(() => financeService.listInvoices(card.account.id), [card.account.id, version]);
  const detail = useAsyncResource(() => financeService.getInvoice(card.account.id, ref), [card.account.id, ref, version]);
  const [paying, setPaying] = useState<"all" | "part" | null>(null);
  const [undoing, setUndoing] = useState<{ id: string; amountCents: number } | null>(null);
  const [refunding, setRefunding] = useState(false);
  const [editingEntry, setEditingEntry] = useState<FinEntry | null>(null);
  const [editingCard, setEditingCard] = useState(false);

  const current = detail.data && detail.data.invoice.ref === ref ? detail.data : null;
  const inv = current?.invoice;
  const neighbors = [...new Set([shiftMonth(card.current.ref, -1), card.current.ref, card.next.ref])];
  const older = (invoices.data ?? []).filter((i) => !neighbors.includes(i.ref));
  const usage = limitUsage(card.usedCents, card.account.creditLimitCents);
  const payer = accounts.find((a) => a.id === card.account.payerAccountId);
  const names = new Map(categories.map((c) => [c.id, c]));
  const purchases = current?.entries.filter((e) => !e.isRefund) ?? [];

  async function undo(): Promise<boolean> {
    if (!undoing) return false;
    try {
      await financeService.undoInvoicePayment(card.account.id, ref, undoing.id);
      toast("Pagamento da fatura estornado");
      onChanged();
      return true;
    } catch (err) {
      toastError(err, "Não foi possível estornar o pagamento");
      return false;
    }
  }

  return (
    <section className={styles.cardPanel} aria-label={`Fatura de ${card.account.name}`}>
      <header className={styles.cardHead}>
        <div>
          <h2 className={styles.panelTitle}>{card.account.name}</h2>
          <p className={styles.tileNote}>
            fecha dia {card.account.closingDay} · vence dia {card.account.dueDay}
            {payer ? ` · paga pelo ${payer.name}` : ""}
          </p>
          <button type="button" className={styles.linkButton} onClick={() => setEditingCard(true)}>
            Editar cartão
          </button>
        </div>
        <div className={styles.cardMonths}>
          <div className={styles.pills} role="group" aria-label="Escolher fatura">
            {neighbors.map((r) => (
              <button key={r} type="button" aria-pressed={r === ref} className={r === ref ? `${styles.pill} ${styles.pillOn}` : styles.pill} onClick={() => setRef(r)}>
                {monthName(r)}
              </button>
            ))}
          </div>
          {older.length > 0 && (
            <select className={styles.control} aria-label="Outras faturas" value={neighbors.includes(ref) ? "" : ref} onChange={(e) => e.target.value && setRef(e.target.value)}>
              <option value="">Outras faturas…</option>
              {older.map((i) => (
                <option key={i.ref} value={i.ref}>{monthTitle(i.ref)} · {formatCents(i.total)}</option>
              ))}
            </select>
          )}
        </div>
        {inv && (
          <div className={styles.cardTotal}>
            <p className={styles.tileValue}>{formatCents(inv.total)}</p>
            <span className={invoiceState(inv)[1]}>{invoiceState(inv)[0]}</span>
          </div>
        )}
      </header>

      {usage !== null && (
        <p className={styles.tileNote}>
          {Math.round(usage * 100)}% do limite usado · disponível {formatCents(card.availableCents ?? 0)}
        </p>
      )}

      {detail.error && <EmptyState title="Não foi possível carregar a fatura" message={detail.error.message} />}
      {!detail.error && !current && <SkeletonRows rows={3} label="Carregando a fatura" />}

      {current && inv && (
        <>
          <p className={styles.tileNote}>
            Compras de {fmtDate(inv.periodStart)} a {fmtDate(inv.closingDate)} · vence em {fmtDate(inv.dueDate)}
            {inv.paidTotal > 0 && inv.remaining > 0 ? ` · pago ${formatCents(inv.paidTotal)}, faltam ${formatCents(inv.remaining)}` : ""}
          </p>
          {current.entries.length === 0 ? (
            <p className={styles.empty}>Nenhuma compra nesta fatura.</p>
          ) : (
            <ul className={styles.purchases} aria-label="Compras da fatura">
              {current.entries.map((e) => (
                <li key={e.id}>
                  <button type="button" className={styles.purchase} onClick={() => setEditingEntry(e)} disabled={e.isRefund}>
                    <span>{dayMonth(e.entryDate)}</span>
                    <span className={styles.purchaseName}>
                      <span className={styles.dot} style={{ background: names.get(e.categoryId ?? "")?.color ?? "var(--muted)" }} aria-hidden="true" />
                      {e.description}
                      {e.isRefund ? " (estorno)" : e.installmentNo ? ` (${e.installmentNo}/${e.installmentTotal})` : ""}
                    </span>
                    <span className={styles.rowMeta}>{names.get(e.categoryId ?? "")?.name ?? "—"}</span>
                    <strong>{e.isRefund ? "− " : ""}{formatCents(e.amountCents)}</strong>
                  </button>
                </li>
              ))}
            </ul>
          )}

          {current.payments.length > 0 && (
            <ul className={styles.lines} aria-label="Pagamentos da fatura">
              {current.payments.map((p) => (
                <li key={p.id} className={styles.line}>
                  <span>
                    Pagamento de {fmtDate(p.paidOn)}
                    <span className={styles.rowMeta}>
                      {p.legacy
                        ? " · anterior à conta pagadora"
                        : ` · ${accounts.find((a) => a.id === p.payerAccountId)?.name ?? "conta pagadora"}`}
                    </span>
                  </span>
                  <span className={styles.rowActions}>
                    <strong>{formatCents(p.amountCents)}</strong>
                    <Button
                      onClick={() => setUndoing({ id: p.id, amountCents: p.amountCents })}
                      aria-label={`Estornar pagamento de ${formatCents(p.amountCents)}`}
                    >
                      Estornar pagamento
                    </Button>
                  </span>
                </li>
              ))}
            </ul>
          )}

          {current.byCategory.length > 0 && (
            <details className={styles.more}>
              <summary>Por categoria</summary>
              <ul className={styles.catList} aria-label="Fatura por categoria">
                {current.byCategory.map((c) => (
                  <li key={c.name}>
                    <div className={styles.catHead}>
                      <span className={styles.catName}>
                        <span className={styles.dot} style={{ background: c.color }} aria-hidden="true" />
                        {c.name}
                      </span>
                      <strong>{formatCents(c.total)}</strong>
                    </div>
                    <div className={styles.track} role="img" aria-label={`${c.name}: ${Math.round(barRatio(c.total, inv.total) * 100)}% da fatura`}>
                      <div className={styles.fill} style={{ width: `${barRatio(c.total, inv.total) * 100}%`, background: c.color }} />
                    </div>
                  </li>
                ))}
              </ul>
            </details>
          )}

          {ref !== card.next.ref && (
            <p className={styles.tileNote}>
              Próxima fatura ({monthName(card.next.ref).toLowerCase()}): {formatCents(card.next.total)} em {card.next.count}{" "}
              {card.next.count === 1 ? "compra" : "compras"}.
            </p>
          )}
        </>
      )}

      <div className={styles.cardActions}>
        <Button onClick={() => setRefunding(true)} disabled={purchases.length === 0}>Lançar estorno</Button>
        {inv && inv.count > 0 && inv.remaining > 0 && <Button onClick={() => setPaying("part")}>Pagar parte</Button>}
        <Button onClick={onNewPurchase}>+ Compra no cartão</Button>
        {inv && inv.count > 0 && inv.remaining > 0 && (
          <Button variant="primary" onClick={() => setPaying("all")}>Pagar fatura</Button>
        )}
      </div>

      {editingEntry && (
        <EntrySheets
          entry={editingEntry}
          categories={categories}
          accounts={accounts}
          profiles={profiles}
          onClose={() => setEditingEntry(null)}
          onChanged={onChanged}
        />
      )}
      {editingCard && (
        <AccountEditModal account={card.account} onClose={() => setEditingCard(false)} onSaved={onChanged} />
      )}
      {paying && inv && (
        <InvoicePaySheet card={card} invoice={inv} accounts={accounts} partial={paying === "part"} onClose={() => setPaying(null)} onPaid={onChanged} />
      )}
      {undoing && (
        <ConfirmDialog
          title="Estornar o pagamento?"
          message={`O pagamento de ${formatCents(undoing.amountCents)} é desfeito: o valor volta para a conta pagadora e a fatura volta a ter esse valor em aberto.`}
          confirmLabel="Estornar"
          onConfirm={undo}
          onClose={() => setUndoing(null)}
        />
      )}
      {refunding && <RefundModal entries={purchases} onClose={() => setRefunding(false)} onDone={onChanged} />}
    </section>
  );
}

/** Estorno (total ou parcial) de uma compra: vira crédito na fatura, nunca receita. */
function RefundModal({ entries, onClose, onDone }: { entries: FinEntry[]; onClose: () => void; onDone: () => void }) {
  const { toast, toastError } = useToast();
  const uid = useId();
  const [id, setId] = useState(entries[0]?.id ?? "");
  const entry = entries.find((e) => e.id === id);
  const [typed, setAmount] = useState<number | null>(null);
  const amount = typed ?? (entry?.amountCents ?? 0) / 100;
  const [date, setDate] = useState(todayIso());
  const [busy, setBusy] = useState(false);
  const cents = Math.round(amount * 100);

  async function save() {
    if (!entry) return;
    setBusy(true);
    try {
      await financeService.refundPurchase(entry.id, { amountCents: cents, date });
      toast("Estorno registrado na fatura");
      onDone();
      onClose();
    } catch (err) {
      toastError(err, "Não foi possível estornar a compra");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title="Estornar compra" onClose={onClose}>
      <div className={form.form}>
        <div className={form.field}>
          <label className={form.label} htmlFor={`${uid}-entry`}>Compra</label>
          <select id={`${uid}-entry`} className={form.select} value={id} onChange={(e) => { setId(e.target.value); setAmount(null); }}>
            {entries.map((e) => (
              <option key={e.id} value={e.id}>{e.description} · {formatCents(e.amountCents)}</option>
            ))}
          </select>
        </div>
        <div className={form.row}>
          <div className={form.field}>
            <label className={form.label} htmlFor={`${uid}-amount`}>Valor estornado</label>
            <CurrencyInput id={`${uid}-amount`} className={form.input} value={amount} onChange={setAmount} />
          </div>
          <div className={form.field}>
            <label className={form.label} htmlFor={`${uid}-date`}>Data do estorno</label>
            <input id={`${uid}-date`} className={form.input} type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
        </div>
        <p className={form.hint}>O estorno reduz a despesa e o valor da fatura. Não conta como receita.</p>
        <div className={form.actions}>
          <Button onClick={onClose} disabled={busy}>Cancelar</Button>
          <Button variant="primary" onClick={() => void save()} disabled={busy || cents <= 0 || !entry}>
            {busy ? "Estornando…" : "Estornar"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
