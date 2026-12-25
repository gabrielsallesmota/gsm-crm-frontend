import { useId, useState } from "react";
import type { AccountKind, FinAccount, FinProfile } from "../../types/finance";
import { ACCOUNT_KIND_LABEL } from "../../types/finance";
import { Button } from "../common/Button";
import { CurrencyInput } from "../common/CurrencyInput";
import { Modal } from "../common/Modal";
import { useToast } from "../../hooks/useToast";
import { financeService } from "../../services/FinanceService";
import form from "../common/Form.module.css";

/** Nova conta ou cartão. */
export function NewAccountModal({
  profiles,
  accounts,
  defaultProfileId,
  onClose,
  onSaved,
}: {
  profiles: FinProfile[];
  accounts: FinAccount[];
  defaultProfileId: string | undefined;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { toast, toastError } = useToast();
  const uid = useId();
  const active = profiles.filter((p) => !p.archived);
  const [name, setName] = useState("");
  const [picked, setProfileId] = useState(defaultProfileId);
  const profileId = picked ?? active[0]?.id ?? "";
  const [kind, setKind] = useState<AccountKind>("conta");
  const [institution, setInstitution] = useState("");
  const [initial, setInitial] = useState(0);
  const [payerId, setPayerId] = useState("");
  const [closingDay, setClosingDay] = useState(10);
  const [dueDay, setDueDay] = useState(20);
  const [limit, setLimit] = useState(0);
  const [busy, setBusy] = useState(false);
  const isCard = kind === "cartao";
  const payers = accounts.filter((a) => a.kind !== "cartao" && !a.archived && a.profileId === profileId);
  const daysOk = !isCard || [closingDay, dueDay].every((d) => Number.isInteger(d) && d >= 1 && d <= 28);

  async function create() {
    setBusy(true);
    try {
      await financeService.createAccount({
        name: name.trim(),
        profileId,
        kind,
        ...(isCard
          ? {
              ...(payerId && payers.some((p) => p.id === payerId) ? { payerAccountId: payerId } : {}),
              closingDay,
              dueDay,
              creditLimitCents: limit > 0 ? Math.round(limit * 100) : null,
            }
          : {
              ...(institution.trim() ? { institution: institution.trim() } : {}),
              initialBalanceCents: Math.round(initial * 100),
            }),
      });
      toast(isCard ? "Cartão cadastrado" : "Conta criada");
      onSaved();
      onClose();
    } catch (err) {
      toastError(err, isCard ? "Não foi possível cadastrar o cartão" : "Não foi possível criar a conta");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title="Nova conta ou cartão" size="sheet" onClose={onClose}>
      <form
        className={form.form}
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim() && profileId && daysOk) void create();
        }}
      >
        <div className={form.field}>
          <label className={form.label} htmlFor={`${uid}-name`}>Nome</label>
          <input id={`${uid}-name`} className={form.input} value={name} maxLength={80} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Nubank PJ" />
        </div>
        <div className={form.row}>
          <div className={form.field}>
            <label className={form.label} htmlFor={`${uid}-profile`}>Perfil</label>
            <select id={`${uid}-profile`} className={form.select} value={profileId} onChange={(e) => setProfileId(e.target.value)}>
              {active.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </div>
          <div className={form.field}>
            <label className={form.label} htmlFor={`${uid}-kind`}>Tipo</label>
            <select id={`${uid}-kind`} className={form.select} value={kind} onChange={(e) => setKind(e.target.value as AccountKind)}>
              {(Object.keys(ACCOUNT_KIND_LABEL) as AccountKind[]).map((k) => (
                <option key={k} value={k}>{ACCOUNT_KIND_LABEL[k]}</option>
              ))}
            </select>
          </div>
        </div>
        {isCard ? (
          <>
            <div className={form.field}>
              <label className={form.label} htmlFor={`${uid}-payer`}>Conta pagadora</label>
              <select id={`${uid}-payer`} className={form.select} value={payerId} onChange={(e) => setPayerId(e.target.value)}>
                <option value="">Escolher ao pagar</option>
                {payers.map((a) => (
                  <option key={a.id} value={a.id}>{a.name}</option>
                ))}
              </select>
            </div>
            <div className={form.row}>
              <div className={form.field}>
                <label className={form.label} htmlFor={`${uid}-closing`}>Dia do fechamento</label>
                <input id={`${uid}-closing`} className={form.input} type="number" min={1} max={28} value={closingDay} onChange={(e) => setClosingDay(Number(e.target.value))} />
              </div>
              <div className={form.field}>
                <label className={form.label} htmlFor={`${uid}-due`}>Dia do vencimento</label>
                <input id={`${uid}-due`} className={form.input} type="number" min={1} max={28} value={dueDay} onChange={(e) => setDueDay(Number(e.target.value))} />
              </div>
            </div>
            <div className={form.field}>
              <label className={form.label} htmlFor={`${uid}-limit`}>Limite</label>
              <CurrencyInput id={`${uid}-limit`} className={form.input} value={limit} onChange={setLimit} />
            </div>
            {!daysOk && <p className={form.error} role="alert">Fechamento e vencimento ficam entre 1 e 28.</p>}
          </>
        ) : (
          <>
            <div className={form.field}>
              <label className={form.label} htmlFor={`${uid}-inst`}>Instituição</label>
              <input id={`${uid}-inst`} className={form.input} value={institution} maxLength={80} onChange={(e) => setInstitution(e.target.value)} placeholder="Ex.: Nubank" />
            </div>
            <div className={form.field}>
              <label className={form.label} htmlFor={`${uid}-initial`}>Saldo inicial</label>
              <CurrencyInput id={`${uid}-initial`} className={form.input} value={initial} onChange={setInitial} />
            </div>
          </>
        )}
        <div className={form.actions}>
          <Button type="button" onClick={onClose} disabled={busy}>Cancelar</Button>
          <Button type="submit" variant="primary" disabled={busy || !name.trim() || !profileId || !daysOk}>
            {isCard ? "Cadastrar cartão" : "Criar conta"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
