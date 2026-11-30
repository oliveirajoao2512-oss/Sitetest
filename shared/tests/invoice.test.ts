// npm run test:rules
import assert from 'node:assert/strict';
import { invoiceForPurchase, planInstallments, splitInstallments, invoiceStatus, nextInvoice } from '../invoice';

// fecha dia 3, vence dia 10
assert.deepEqual(invoiceForPurchase('2026-11-02', 3, 10), { reference_month: '2026-11', closing_date: '2026-11-03', due_date: '2026-11-10' });
assert.equal(invoiceForPurchase('2026-11-03', 3, 10).reference_month, '2026-12'); // no dia do fechamento vai para a próxima
assert.equal(invoiceForPurchase('2026-11-20', 3, 10).reference_month, '2026-12');
// fecha dia 25, vence dia 5 (mês seguinte)
assert.deepEqual(invoiceForPurchase('2026-11-20', 25, 5), { reference_month: '2026-12', closing_date: '2026-11-25', due_date: '2026-12-05' });
assert.equal(invoiceForPurchase('2026-11-26', 25, 5).due_date, '2027-01-05');
// dia 31 em fevereiro
assert.deepEqual(invoiceForPurchase('2027-02-10', 31, 8), { reference_month: '2027-03', closing_date: '2027-02-28', due_date: '2027-03-08' });
// virada de ano
assert.equal(invoiceForPurchase('2026-12-28', 20, 27).reference_month, '2027-01');

assert.deepEqual(splitInstallments(10000, 3), [3334, 3333, 3333]);
assert.equal(splitInstallments(10000, 3).reduce((a, b) => a + b), 10000);

const tv = planInstallments('2026-11-02', 120000, 3, 3, 10);
assert.deepEqual(tv.map(p => [p.number, p.amount_cents, p.invoice.due_date, p.competence_month]), [
  [1, 40000, '2026-11-10', '2026-11'], [2, 40000, '2026-12-10', '2026-12'], [3, 40000, '2027-01-10', '2027-01'],
]);
assert.deepEqual(planInstallments('2026-11-20', 12000, 1, 3, 10).map(p => [p.invoice.reference_month, p.competence_month]), [['2026-12', '2026-11']]);
assert.deepEqual(planInstallments('2026-11-02', 120000, 3, 3, 10, 'total').map(p => p.competence_month), ['2026-11', '2026-11', '2026-11']);

const inv = (ref: string, closing: string, due: string, total: number, paid: number, amountDue: number) =>
  ({ invoice_id: ref, card_id: 'c', reference_month: ref, closing_date: closing, due_date: due, total_cents: total, paid_cents: paid, amount_due_cents: amountDue });
const nov = inv('2026-11', '2026-11-03', '2026-11-10', 40000, 40000, 0);
const dez = inv('2026-12', '2026-12-03', '2026-12-10', 47000, 0, 47000);
assert.equal(invoiceStatus(nov, '2026-11-30'), 'paga');
assert.equal(invoiceStatus(dez, '2026-11-30'), 'aberta');
assert.equal(invoiceStatus(dez, '2026-12-05'), 'fechada');
assert.equal(invoiceStatus(dez, '2026-12-11'), 'vencida');
assert.deepEqual(nextInvoice([nov, dez], '2026-11-30'), { invoice: dez, toPay: 47000, overdue: false });
const novUnpaid = inv('2026-11', '2026-11-03', '2026-11-10', 40000, 0, 40000);
const dezCum = inv('2026-12', '2026-12-03', '2026-12-10', 47000, 0, 87000);
assert.deepEqual(nextInvoice([novUnpaid, dezCum], '2026-11-30'), { invoice: dezCum, toPay: 87000, overdue: true });
console.log('regras do cartão: todos os casos ok');
