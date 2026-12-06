import { describe, expect, it } from 'vitest';
import { StatementAccumulator, type TextSpan } from './extraction';

const span = (text: string, x: number, y: number, height = 4.5): TextSpan => ({ text, x, y, height, width: text.length * height * .5 });
const head = (y = 600) => [
  span('Trans. Time', 56.3, y), span('Value Date', 123.1, y), span('Description', 164, y),
  span('Debit', 290.3, y), span('(₦)', 303, y), span('Credit', 331.2, y), span('(₦)', 345, y),
  span('Balance After', 372.1, y), span('(₦)', 403, y), span('Channel', 420.5, y), span('Transaction Reference', 461.5, y),
];
function summary(out: string, incoming: string, debits: number, credits: number, y = 680, name = 'Wallet Account') {
  return [span(name, 51, y + 20, 8), span('Total Debit', 219.3, y, 5.3), span('Debit Count', 387.6, y, 5.3),
    span('₦', 219.3, y - 10.2, 6), span(out, 223.7, y - 10.2, 6), span(String(debits), 387.6, y - 10.2, 6),
    span('Total Credit', 219.3, y - 28, 5.3), span('Credit Count', 387.6, y - 28, 5.3),
    span('₦', 219.3, y - 38.2, 6), span(incoming, 223.7, y - 38.2, 6), span(String(credits), 387.6, y - 38.2, 6)];
}
function tx(y: number, date: string, debit: string, credit: string, descriptions: string[], descriptionYs?: number[]) {
  return [span(`${date} 12:34:56`, 56.3, y), span(date, 123.1, y), span(debit, 290.3, y), span(credit, 331.2, y),
    span('999,999.99', 372.1, y), span('Wallet', 420.5, y), span('12345678901234567890', 461.5, y),
    ...descriptions.map((text, index) => span(text, 164, descriptionYs?.[index] ?? y + (descriptions.length - 1) * 4.5 - index * 9 - .2))];
}

describe('OPay wallet and savings export layout', () => {
  it('reads an explicitly labelled account holder name above the table', () => {
    const parser = new StatementAccumulator();
    parser.addPage([span('Account Name: Tomi Bello', 51, 730), ...summary('10.00', '0.00', 1, 0), ...head(), ...tx(560, '01 Dec 2026', '10.00', '--', ['Food'])], 1);
    expect(parser.finish().account_holder_name).toBe('Tomi Bello');
  });

  it.each([
    [span('Account Name', 51, 730), span('Tomi Bello', 120, 730), span('Account Number', 300, 730), span('0123456789', 400, 730)],
    [span('Name', 51, 730), span(':', 78, 730), span('Tomi Bello', 90, 730), span('Phone Number', 300, 730), span('08012345678', 400, 730)],
    [span('Account', 51, 730), span('Name', 80, 730), span('Account Number', 300, 730), span('Tomi Bello', 51, 718), span('0123456789', 300, 718)],
    [span('Account Number', 51, 730), span('Customer Name', 300, 730), span('0123456789', 51, 718), span('Tomi Bello', 300, 718)],
  ])('reads names from account details split across PDF text items', (...details) => {
    const parser = new StatementAccumulator();
    parser.addPage([...details, ...summary('10.00', '0.00', 1, 0), ...head(), ...tx(560, '01 Dec 2026', '10.00', '--', ['Food'])], 1);
    expect(parser.finish().account_holder_name).toBe('Tomi Bello');
  });

  it('does not mistake transaction names or other account details for the holder', () => {
    const parser = new StatementAccumulator();
    parser.addPage([span('Name', 51, 730), span('Account Number', 300, 730), span('0123456789', 300, 718), ...summary('10.00', '0.00', 1, 0), ...head(), ...tx(560, '01 Dec 2026', '10.00', '--', ['Name: Ada Okafor'])], 1);
    expect(parser.finish().account_holder_name).toBeUndefined();
  });
  it('reads named-month dates, split currency headers, and headerless continuation pages', () => {
    const parser = new StatementAccumulator();
    parser.addPage([...summary('10.00', '20.00', 1, 1), ...head(), ...tx(560, '01 Dec 2026', '10.00', '--', ['MTN airtime', 'bundle'])], 1);
    parser.addPage(tx(750, '02 Dec 2026', '--', '20.00', ['Receipt']), 2);
    const report = parser.finish();
    expect(report.transactions.map(row => [row.date, row.amount_minor])).toEqual([['2026-12-01', -1000], ['2026-12-02', 2000]]);
    expect(report.transactions[0].description).toBe('MTN airtime bundle');
    expect(report.quality).toMatchObject({ status: 'ok', reconciliation: 'passed', warnings: [] });
  });

  it('joins a description beginning on the previous page to the next dated row', () => {
    const parser = new StatementAccumulator();
    parser.addPage([...summary('20.00', '30.00', 2, 1), ...head(), ...tx(70, '01 Dec 2026', '10.00', '--', ['Food']), span('Electricity utility', 164, 42)], 1);
    parser.addPage([...tx(750, '02 Dec 2026', '10.00', '--', ['payment']), ...tx(730, '03 Dec 2026', '--', '30.00', ['Receipt'])], 2);
    const report = parser.finish();
    expect(report.transactions[1]).toMatchObject({ description: 'Electricity utility payment', category: 'bills', source_page: 2 });
    expect(report.quality.status).toBe('ok');
  });

  it('completes a long description after the dated row crosses a page boundary', () => {
    const parser = new StatementAccumulator();
    parser.addPage([...summary('20.00', '30.00', 2, 1), ...head(), ...tx(84.1, '01 Dec 2026', '10.00', '--', ['Food']), ...tx(40.6, '02 Dec 2026', '10.00', '--', ['Electricity', 'utility'], [68.9, 59.9])], 1);
    parser.addPage([span('bill', 164, 749.9), span('payment', 164, 740.9), span('completed', 164, 731.9), ...tx(710, '03 Dec 2026', '--', '30.00', ['Receipt'])], 2);
    const report = parser.finish();
    expect(report.transactions[1]).toMatchObject({ description: 'Electricity utility bill payment completed', category: 'bills', source_page: 1 });
    expect(report.transactions).toHaveLength(3);
    expect(report.transactions.map(transaction => transaction.account_section)).toEqual(['wallet', 'wallet', 'wallet']);
    expect(report.quality.status).toBe('ok');
  });

  it('keeps rows above a savings summary and reconciles both account sections', () => {
    const parser = new StatementAccumulator();
    parser.addPage([...summary('10.00', '20.00', 1, 1), ...head(), ...tx(560, '01 Dec 2026', '10.00', '--', ['Food'])], 1);
    parser.addPage([...tx(750, '02 Dec 2026', '--', '20.00', ['Receipt']), ...summary('0.00', '30.00', 0, 1, 670, 'Savings Account'), ...head(590), ...tx(560, '03 Dec 2026', '--', '30.00', ['Savings receipt'])], 2);
    const report = parser.finish();
    expect(report.transactions).toHaveLength(3);
    expect(report.transactions.map(transaction => transaction.account_section)).toEqual(['wallet', 'wallet', 'savings']);
    expect(report.insights.total_received_minor).toBe(5000);
    expect(report.quality).toMatchObject({ status: 'ok', reconciliation: 'passed' });
  });

  it('does not count a repeated summary twice while the section is still incomplete', () => {
    const parser = new StatementAccumulator();
    parser.addPage([...summary('20.00', '0.00', 2, 0), ...head(), ...tx(560, '01 Dec 2026', '10.00', '--', ['Food'])], 1);
    parser.addPage([...summary('20.00', '0.00', 2, 0), ...head(), ...tx(560, '02 Dec 2026', '10.00', '--', ['Food'])], 2);
    expect(parser.finish().quality.status).toBe('ok');
  });

  it('keeps wallet and savings separate even when their printed summaries are identical', () => {
    const parser = new StatementAccumulator();
    parser.addPage([...summary('20.00', '0.00', 2, 0), ...head(), ...tx(560, '01 Dec 2026', '10.00', '--', ['Food'])], 1);
    parser.addPage([...summary('20.00', '0.00', 2, 0, 680, 'Savings Account'), ...head(), ...tx(560, '02 Dec 2026', '10.00', '--', ['Savings transfer'])], 2);
    const report = parser.finish();
    expect(report.quality.reconciliation).toBe('failed');
    expect(report.quality.warnings.filter(warning => warning.code === 'section_totals_mismatch')).toEqual([
      expect.objectContaining({ page: 1, message: expect.stringContaining('wallet') }),
      expect.objectContaining({ page: 2, message: expect.stringContaining('savings') }),
    ]);
  });

  it('keeps malformed dates and section/count discrepancies visible', () => {
    const parser = new StatementAccumulator();
    parser.addPage([...summary('20.00', '0.00', 2, 0), ...head(), ...tx(560, '01 Dec 2026', '10.00', '--', ['Food']), ...tx(540, '31 Feb 2026', '10.00', '--', ['Private recipient'])], 1);
    const report = parser.finish();
    expect(report.transactions).toHaveLength(1);
    expect(report.quality.warnings.map(warning => warning.code)).toEqual(expect.arrayContaining(['invalid_date', 'count_mismatch', 'section_totals_mismatch', 'section_count_mismatch', 'totals_mismatch']));
    expect(JSON.stringify(report.quality)).not.toContain('Private recipient');
    expect(report.quality.reconciliation).toBe('failed');
  });
});
