import { categorize, generateInsights } from './domain';
import type { Transaction, WrapResult } from './types';

// Every aggregate is computed from these fictional rows, just like an actual import.
const transactions: Transaction[] = [];
for (let month = 1; month <= 6; month++) {
  const rows: [string, number][] = [
    ['Synthetic receipt', 32000000 + month * 600000],
    ['Transfer to Ada Okafor | OPay | 0000000000', -8600000 - month * 270000],
    ['Groceries', -2400000 - month * 80000],
    ['Electricity', -650000], ['MTN airtime', -350000], ['MTN data bundle', -200000],
    ['Shopping', -4200000 - month * 130000], ['Bolt transport', -450000],
  ];
  if (month === 5) rows.push(['Food cafe', -550000], ['Bank transfer', -1250000]);
  for (const [index, [description, amount_minor]] of rows.entries()) {
    transactions.push({ date: `2026-${String(month).padStart(2, '0')}-${String(index + 1).padStart(2, '0')}`, description, amount_minor, category: categorize(description, amount_minor), type: amount_minor < 0 ? 'debit' : 'credit', source_page: month, source_row: index + 2 });
  }
}
export const demoReport: WrapResult = { schema_version: '1.0', account_holder_name: 'Tomi Bello', transactions, insights: generateInsights(transactions), quality: { status: 'ok', pages_processed: 0, warnings: [], reconciliation: 'not_available' } };
