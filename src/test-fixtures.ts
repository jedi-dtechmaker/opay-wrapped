import { generateInsights } from './lib/domain';
import type { Transaction, WrapResult } from './lib/types';

/** Synthetic financial data for regression tests only. */
export function summaryDifferenceReport(): WrapResult {
  const transactions: Transaction[] = [
    { date: '2026-12-01', description: 'Synthetic private purchase', amount_minor: -1000, type: 'debit', category: 'other', source_page: 1, source_row: 2 },
    { date: '2026-12-02', description: 'Synthetic private receipt', amount_minor: 2000, type: 'credit', category: 'income', source_page: 1, source_row: 3 },
  ];
  return {
    schema_version: '1.0', transactions, insights: generateInsights(transactions),
    quality: {
      status: 'needs_review', reconciliation: 'failed', pages_processed: 1,
      warnings: [{ code: 'section_totals_mismatch', message: 'The wallet section’s extracted rows do not match its printed Total Debit.', page: 1, row: null }, { code: 'totals_mismatch', message: 'The listed transactions do not reconcile with the printed statement summary.', page: null, row: null }],
      summary_checks: [{ section: 'wallet', page: 1, money_out: { printed_minor: 1200, extracted_minor: 1000 }, money_in: { printed_minor: 2000, extracted_minor: 2000 }, debit_count: { printed: 1, extracted: 1 }, credit_count: { printed: 1, extracted: 1 } }],
    },
  };
}

export function mixedAccountReport(): WrapResult {
  const report = summaryDifferenceReport();
  report.transactions = report.transactions.map(transaction => ({ ...transaction, account_section: 'wallet' }));
  report.transactions.push(
    { date: '2026-12-03', description: 'Synthetic savings withdrawal', amount_minor: -500, type: 'debit', category: 'transfers', account_section: 'savings', source_page: 2, source_row: 2 },
    { date: '2026-12-04', description: 'Synthetic savings credit', amount_minor: 3000, type: 'credit', category: 'income', account_section: 'savings', source_page: 2, source_row: 3 },
  );
  report.insights = generateInsights(report.transactions);
  report.quality.pages_processed = 2;
  report.quality.summary_checks!.push({ section: 'savings', page: 2, money_out: { printed_minor: 500, extracted_minor: 500 }, money_in: { printed_minor: 3000, extracted_minor: 3000 }, debit_count: { printed: 1, extracted: 1 }, credit_count: { printed: 1, extracted: 1 } });
  return report;
}
