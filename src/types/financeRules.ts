/** Regras, propostas, dívidas, alertas e projeção (contrato `API_REGRAS_DIVIDAS.md`). Centavos. */
import type { TransferKind } from "./finance";

export type RuleTrigger = "on_receipt" | "month_close";
export type DestinationType = "expense" | "save" | "debt";

export interface RuleBase {
  includeIncome: boolean;
  categoryIds: string[];
  accountIds: string[];
  transferKinds: TransferKind[];
}

export interface RuleDestination {
  /** Ausente em destino novo. */
  id?: string;
  type: DestinationType;
  shareBps: number | null;
  fixedCents: number | null;
  description: string | null;
  categoryId: string | null;
  accountId: string | null;
  goalId: string | null;
  debtId: string | null;
}

export interface Rule {
  id: string;
  profileId: string;
  name: string;
  trigger: RuleTrigger;
  position: number;
  active: boolean;
  validFrom: string | null;
  validUntil: string | null;
  sourceAccountId: string;
  base: RuleBase;
  destinations: RuleDestination[];
  rowVersion: number;
}

export type RuleInput = Omit<Rule, "id" | "rowVersion" | "position" | "active" | "validFrom"> & {
  position?: number;
  active?: boolean;
  validFrom?: string | null;
};

export type RunStatus = "pending" | "confirmed" | "ignored";

export interface RunItem {
  destinationId: string;
  type: DestinationType;
  label: string;
  amountCents: number;
  shareBps: number | null;
  fixedCents: number | null;
  capped: boolean;
  created: { type: string; id: string; paid: boolean } | null;
}

export interface RuleRun {
  id: string;
  ruleId: string;
  ruleName: string;
  profileId: string;
  trigger: RuleTrigger;
  status: RunStatus;
  month: string;
  source: { type: string; id: string; date: string; description: string; amountCents: number } | null;
  baseCents: number;
  totalCents: number;
  items: RunItem[];
  canConfirm: boolean;
  canUndo: boolean;
  decidedAt: string | null;
}

export interface ConfirmRunInput {
  items?: { destinationId: string; amountCents: number }[];
  expectedTotalCents?: number;
  dueDate?: string;
}

export interface Simulation {
  profileId: string;
  month: string;
  canConfirm: boolean;
  receivedCents: number;
  expensesCents: number;
  transfersOutCents: number;
  onReceiptCents: number;
  leftoverCents: number;
  onReceipt: { ruleId: string; name: string; totalCents: number; status: string }[];
  rules: {
    ruleId: string;
    name: string;
    position: number;
    status: string;
    baseCents: number;
    totalCents: number;
    items: RunItem[];
  }[];
  finalLeftoverCents: number;
}

export interface DebtMovement {
  id: string;
  kind: "payment" | "adjustment";
  amountCents: number;
  date: string;
  reason: string | null;
  entryId: string | null;
  paid: boolean;
}

export interface Debt {
  id: string;
  profileId: string;
  name: string;
  originalCents: number;
  balanceCents: number;
  paidCents: number;
  committedCents: number;
  availableCents: number;
  percentPaidBps: number;
  priority: number;
  dueDay: number | null;
  notes: string | null;
  settled: boolean;
  archived: boolean;
  linkedRules: { ruleId: string; name: string; shareBps: number | null; fixedCents: number | null }[];
  rowVersion: number;
  movements?: DebtMovement[];
}

export interface DebtInput {
  profileId: string;
  name: string;
  originalCents: number;
  balanceCents?: number;
  priority?: number;
  dueDay?: number | null;
  notes?: string | null;
}

export type DebtUpdate = Partial<
  Pick<DebtInput, "name" | "originalCents" | "priority" | "dueDay" | "notes">
> & { archived?: boolean };

export interface DebtPaymentInput {
  amountCents: number;
  paidOn?: string;
  createEntry?: boolean;
  accountId?: string;
  categoryId?: string;
}

export interface AlertItem {
  id: string;
  profileId: string;
  description: string;
  dueDate: string;
  amountCents: number;
}

export interface FinanceAlerts {
  overdue: { count: number; totalCents: number; items: AlertItem[] };
  dueSoon: { count: number; totalCents: number; items: AlertItem[] };
  closedInvoices: {
    cardId: string;
    cardName: string;
    ref: string;
    dueDate: string;
    remainingCents: number;
  }[];
  overBudget: {
    profileId: string;
    categoryId: string;
    name: string;
    availableCents: number;
    spentCents: number;
  }[];
  pendingProposals: { count: number; totalCents: number };
}

export interface Projection {
  startDate: string;
  endDate: string;
  profiles: {
    profileId: string;
    name: string;
    kind: "pf" | "pj";
    startBalanceCents: number;
    endBalanceCents: number;
    minBalanceCents: number;
    minBalanceDate: string | null;
    months: { month: string; inCents: number; outCents: number; endBalanceCents: number }[];
  }[];
}
