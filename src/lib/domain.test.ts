import { describe, expect, it } from 'vitest';
import { categorize, generateInsights, parseAmount, parseDate } from './domain';
import { demoReport } from './demo';

describe('exact financial normalization', () => {
  it.each([['-NGN 1,234.56', -123456], ['NGN +0.10', 10], ['(1,234.56)', -123456], ['+₦1,000', 100000], ['−0.01', -1]])('parses %s in integer kobo', (value, expected) => expect(parseAmount(value)).toBe(expected));
  it.each(['1,23.00', '1.001', 'NaN', 'Infinity', '-+1', '(+1)', '0', '90071992547410.00'])('rejects %s', value => expect(() => parseAmount(value)).toThrow());
  it('validates real day-first dates including leap years', () => {
    expect(parseDate('05/12/2026')).toBe('2026-12-05');
    expect(parseDate('29/02/2024 23:59:01')).toBe('2024-02-29');
    expect(parseDate('05 Dec 2026 12:34:56')).toBe('2026-12-05');
    expect(parseDate('9 Jan 2026')).toBe('2026-01-09');
    for (const value of ['29/02/2025', '31/04/2026', '2026-12-05', '01/01/2026 25:00', '31 Feb 2026', '01 Foo 2026']) expect(() => parseDate(value)).toThrow();
  });
  it('treats savings as transfers and receipts as money in', () => {
    expect(categorize('OWealth auto-save', -100)).toBe('transfers');
    expect(categorize('Transfer to restaurant', -100)).toBe('transfers');
    expect(categorize('Refund from shop', 100)).toBe('income');
  });
  it('reconciles category/month sums and keeps duplicate payments', () => {
    const tx = { ...demoReport.transactions[1], amount_minor: -10 };
    const insights = generateInsights([tx, tx, { ...tx, amount_minor: 100, type: 'credit' }]);
    expect(insights.total_spent_minor).toBe(20);
    expect(insights.net_flow_minor).toBe(80);
    expect(insights.transaction_count).toBe(3);
    expect(insights.monthly_spend[0].amount_minor).toBe(20);
    expect(insights.category_spend[0].amount_minor).toBe(20);
  });
  it('rejects sums outside the safe integer range', () => {
    const tx = { ...demoReport.transactions[1], amount_minor: -Number.MAX_SAFE_INTEGER };
    expect(() => generateInsights([tx, tx])).toThrow(/safe range/);
  });
  it('calculates every demo metric from the demo rows', () => {
    expect(generateInsights(demoReport.transactions)).toEqual(demoReport.insights);
  });
  it('defines empty and credit-only summaries', () => {
    expect(generateInsights([]).biggest_expense).toBeNull();
    expect(generateInsights([demoReport.transactions[0]]).total_spent_minor).toBe(0);
  });
});
