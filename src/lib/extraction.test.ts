import { describe, expect, it } from 'vitest';
import { StatementAccumulator, type TextSpan } from './extraction';
function row(y: number, values: string[], positions = [40, 145, 370, 490]): TextSpan[] {
  return values.filter(value => value !== undefined).map((text, index) => ({ text, x: positions[index], y, width: text.length * 5, height: 10 }));
}
const head = () => row(750, ['Date', 'Description', 'Amount', 'Balance']);

describe('conservative multi-page table extraction', () => {
  it('anchors amount to its header and never uses balance', () => {
    const parser = new StatementAccumulator();
    parser.addPage([...head(), ...row(730, ['01/01/2026', 'Airtime', '-0.10', '999.90']), ...row(710, ['01/01/2026', 'Airtime', '-0.10', '999.80'])], 1);
    parser.addPage([...head(), ...row(730, ['05/02/2026', 'Receipt', '+1.00', '1000.80']), ...row(690, ['Total Money In: 1.00']), ...row(670, ['Total Money Out: 0.20'])], 2);
    const report = parser.finish();
    expect(report.transactions.map(tx => tx.amount_minor)).toEqual([-10, -10, 100]);
    expect(report.insights.total_spent_minor).toBe(20);
    expect(report.quality).toMatchObject({ status: 'ok', pages_processed: 2, reconciliation: 'passed' });
  });
  it('joins same-page wrapped descriptions and tolerates repeated headers', () => {
    const parser = new StatementAccumulator();
    parser.addPage([...head(), ...row(730, ['01/01/2026', 'Electricity', '-100.00', '500.00']), ...row(718, ['', 'utility payment', '', '']), ...row(690, ['Date', 'Description', 'Amount', 'Balance']), ...row(670, ['02/01/2026', 'MTN', '-10.00', '490.00'])], 1);
    const report = parser.finish();
    expect(report.transactions[0].description).toBe('Electricity utility payment');
    expect(report.transactions[0].category).toBe('bills');
    expect(report.transactions).toHaveLength(2);
  });
  it('flags malformed dates and unknown pages without leaking source text', () => {
    const parser = new StatementAccumulator();
    parser.addPage([...head(), ...row(730, ['01/01/2026', 'Valid', '-1.00', '500.00']), ...row(710, ['31/02/2026', 'Private recipient 12345', '-10.00', '490.00'])], 1);
    parser.addPage(row(730, ['01/01/2026', 'Secret account', '-1.00']), 2);
    const report = parser.finish();
    expect(report.transactions).toHaveLength(1);
    expect(report.quality.status).toBe('needs_review');
    expect(report.quality.warnings.map(w => w.code)).toContain('invalid_date');
    expect(report.quality.warnings.map(w => w.code)).toContain('unsupported_layout');
    expect(JSON.stringify(report.quality)).not.toMatch(/12345|Private|Secret/);
  });
  it('refuses scans and headerless data when no valid rows exist', () => {
    const parser = new StatementAccumulator(); parser.addPage([], 1);
    expect(() => parser.finish()).toThrow(/No supported transactions/);
  });
  it('reports printed totals mismatch', () => {
    const parser = new StatementAccumulator();
    parser.addPage([...head(), ...row(730, ['01/01/2026', 'Food', '-1.00', '9.00']), ...row(690, ['Total Money In: 0.00']), ...row(670, ['Total Money Out: 2.00'])], 1);
    expect(parser.finish().quality.reconciliation).toBe('failed');
  });
  it('flags possible transactions before a recognized header', () => {
    const parser = new StatementAccumulator();
    parser.addPage([...row(780, ['01/01/2026', 'Before header', '-1.00']), ...head(), ...row(730, ['02/01/2026', 'Food', '-2.00'])], 1);
    expect(parser.finish().quality.warnings[0].code).toBe('unanchored_row');
  });
  it('supports explicit debit and credit columns but rejects rows using both', () => {
    const parser = new StatementAccumulator();
    parser.addPage([...row(750, ['Date', 'Narration', 'Debit', 'Credit']), ...row(730, ['01/01/2026', 'Food', '1.00', '']), ...row(710, ['02/01/2026', 'Receipt', '', '2.00']), ...row(690, ['03/01/2026', 'Ambiguous', '1.00', '1.00'])], 1);
    const report = parser.finish();
    expect(report.transactions.map(tx => tx.amount_minor)).toEqual([-100, 200]);
    expect(report.quality.warnings[0].code).toBe('ambiguous_amount');
  });
});
