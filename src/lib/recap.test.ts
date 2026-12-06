import { describe, expect, it } from 'vitest';
import { mixedAccountReport, summaryDifferenceReport } from '../test-fixtures';
import { demoReport } from './demo';
import { availableRecapScopes, getRecapTotals, selectRecapReport } from './recap';
import { getSharePolicy } from './share-policy';

describe('printed account totals and independently scoped stories', () => {
  it('defaults to wallet and never adds printed, listed, or savings totals together', () => {
    const original = mixedAccountReport();
    const report = selectRecapReport(original);
    expect(availableRecapScopes(original)).toEqual(['wallet', 'savings']);
    expect(report.recap_scope).toBe('wallet');
    expect(report.transactions).toHaveLength(2);
    expect(report.insights.total_spent_minor).toBe(1000);
    expect(getRecapTotals(report)).toMatchObject({ money_out_minor: 1200, money_in_minor: 2000, net_flow_minor: 800, basis: 'printed', scope: 'wallet' });
    expect(report.insights.category_spend.reduce((sum, category) => sum + category.amount_minor, 0)).toBe(1000);
    expect(original.transactions).toHaveLength(4);
    expect(original.insights.total_spent_minor).toBe(1500);
    expect(getSharePolicy(report)).toBe('acknowledge_summary_difference');
  });

  it('selects savings independently and excludes the wallet mismatch from its review', () => {
    const report = selectRecapReport(mixedAccountReport(), 'savings');
    expect(report.transactions).toHaveLength(2);
    expect(report.transactions.every(transaction => transaction.account_section === 'savings')).toBe(true);
    expect(report.insights.transaction_count).toBe(2);
    expect(getRecapTotals(report)).toMatchObject({ money_out_minor: 500, money_in_minor: 3000, basis: 'printed', scope: 'savings' });
    expect(report.quality.reconciliation).toBe('passed');
    expect(report.quality.warnings).toHaveLength(0);
    expect(getSharePolicy(report)).toBe('review');
  });

  it('does not silently export a combined report before choosing an account', () => {
    expect(getSharePolicy(mixedAccountReport())).toBe('blocked');
    expect(getRecapTotals(mixedAccountReport()).scope).toBe('statement');
  });

  it('handles a single account, unavailable printed totals, and exact printed zero totals', () => {
    expect(getRecapTotals(selectRecapReport(summaryDifferenceReport())).money_out_minor).toBe(1200);
    expect(getRecapTotals(selectRecapReport(demoReport))).toMatchObject({ basis: 'listed', money_out_minor: demoReport.insights.total_spent_minor });
    const report = summaryDifferenceReport();
    report.quality.summary_checks![0].money_out.printed_minor = 0;
    report.quality.summary_checks![0].money_in.printed_minor = 0;
    expect(getRecapTotals(selectRecapReport(report))).toMatchObject({ money_out_minor: 0, money_in_minor: 0, basis: 'printed' });
  });

  it('retains parsing failures and count failures after selecting an account', () => {
    const report = mixedAccountReport();
    report.quality.warnings.push({ code: 'invalid_amount', message: 'An amount was excluded.', page: 1, row: 8 });
    expect(getSharePolicy(selectRecapReport(report))).toBe('incomplete');
    report.quality.warnings.pop();
    report.quality.summary_checks![0].debit_count.printed = 2;
    expect(getSharePolicy(selectRecapReport(report))).toBe('incomplete');
  });

  it('blocks unassigned rows and ambiguous duplicate account summaries', () => {
    const unassigned = mixedAccountReport();
    delete unassigned.transactions[0].account_section;
    expect(getSharePolicy(selectRecapReport(unassigned))).toBe('incomplete');
    const duplicate = summaryDifferenceReport();
    duplicate.quality.summary_checks!.push(structuredClone(duplicate.quality.summary_checks![0]));
    expect(getSharePolicy(selectRecapReport(duplicate))).toBe('incomplete');
  });
});
