import assert from "node:assert/strict";
import { describe, it, test } from "node:test";
import { entriesOfMonth, groupOf, monthRows, monthSums, profileResult, sortRows } from "../src/utils/financeMonth.ts";
import { splitShares } from "../src/utils/financeRules.ts";
import type { CardOverview, FinEntry, InvoiceSummary } from "../src/types/finance.ts";

const entry = (over: Partial<FinEntry>): FinEntry =>
  ({ id: "e", kind: "expense", amountCents: 100, entryDate: "2031-03-02", dueDate: null, paidAt: null, invoiceRef: null, status: "pending", ...over }) as FinEntry;

const card = { account: { id: "c1" } } as CardOverview;
const invoice = { ref: "2031-03", dueDate: "2031-03-20", status: "closed", total: 900, remaining: 600 } as InvoiceSummary;

describe("tela do mês", () => {
  it("compra de cartão entra só pela fatura: nunca soma as duas", () => {
    const rows = monthRows([entry({ id: "compra", invoiceRef: "2031-03", amountCents: 900 }), entry({ id: "luz" })], [{ card, invoice }]);
    assert.deepEqual(rows.map((r) => r.id), ["luz", "inv:c1:2031-03"]);
    assert.equal(monthSums(rows).payableCents, 700);
  });

  it("receita atrasada continua em 'A receber'", () => {
    const row = monthRows([entry({ kind: "income", status: "overdue" })], [])[0]!;
    assert.equal(groupOf(row), "receivable");
  });
});

describe("divisão da sobra", () => {
  it("não perde centavo", () => {
    assert.deepEqual(splitShares(13_995, [5000, 5000]), [6998, 6997]);
    assert.deepEqual(splitShares(100, [3333, 3333, 3334]), [33, 33, 34]);
    assert.deepEqual(splitShares(100, []), []);
  });
});

test("sobra por perfil: fatura pelo vencimento e transferência só entre perfis", () => {
  const rows = [
    { type: "entry", id: "a", date: "2031-05-05", entry: { profileId: "pf", kind: "income", amountCents: 1000 } },
    { type: "entry", id: "b", date: "2031-04-30", entry: { profileId: "pf", kind: "expense", amountCents: 999 } },
    { type: "invoice", id: "c", date: "2031-05-10", card: { account: { profileId: "pf" } }, invoice: { total: 300 } },
  ] as never;
  const transfers = [
    { fromProfileId: "pj", toProfileId: "pf", amountCents: 500 },
    { fromProfileId: "pf", toProfileId: "pf", amountCents: 700 },
  ] as never;
  assert.equal(profileResult(rows, transfers, "pf", "2031-05"), 1200);
  assert.equal(profileResult(rows, transfers, "pj", "2031-05"), -500);
});

test("o mês é o do vencimento, não o da data do lançamento", () => {
  const all = [
    entry({ id: "lancada-antes", entryDate: "2030-12-25", dueDate: "2031-01-04" }),
    entry({ id: "vence-depois", entryDate: "2031-01-25", dueDate: "2031-02-04" }),
    entry({ id: "sem-vencimento", entryDate: "2031-01-10" }),
    entry({ id: "atrasada", entryDate: "2030-12-01", dueDate: "2030-12-10", status: "overdue" }),
  ];
  const ids = (current: boolean) => entriesOfMonth(all, "2031-01", current).map((e) => e.id);
  assert.deepEqual(ids(false), ["lancada-antes", "sem-vencimento"]);
  assert.deepEqual(ids(true), ["lancada-antes", "sem-vencimento", "atrasada"]);
});

test("ordenar por vencimento, valor e nome", () => {
  const rows = monthRows(
    [
      entry({ id: "b", description: "Barbeiro", amountCents: 100, dueDate: "2031-03-09" }),
      entry({ id: "a", description: "Água", amountCents: 500, dueDate: "2031-03-20" }),
      entry({ id: "c", description: "Condomínio", amountCents: 900, dueDate: "2031-03-05" }),
    ],
    [],
  );
  const ids = (by: "date" | "amount-desc" | "amount-asc" | "name") => sortRows(rows, by).map((r) => r.id).join("");
  assert.equal(ids("date"), "cba");
  assert.equal(ids("amount-desc"), "cab");
  assert.equal(ids("amount-asc"), "bac");
  assert.equal(ids("name"), "abc");
});
