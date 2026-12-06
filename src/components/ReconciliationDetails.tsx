import { money } from '../lib/format';
import type { SummaryCheck } from '../lib/types';

export function ReconciliationDetails({ checks, countsMatch, transactionCount, usesPrintedTotals = true }: { checks: SummaryCheck[]; countsMatch: boolean; transactionCount: number; usesPrintedTotals?: boolean }) {
  const differences = checks.flatMap(check => (['money_out', 'money_in'] as const).flatMap(field => {
    const amount = check[field];
    return amount.printed_minor !== null && amount.printed_minor !== amount.extracted_minor ? [{ check, field, amount }] : [];
  }));
  if (!differences.length) return null;
  return <section className="reconciliation-details" aria-label="Printed summary differences">
    <h3>Where the totals differ</h3>
    {countsMatch && <p className="count-match">Printed debit and credit counts match: {transactionCount.toLocaleString('en-NG')} transactions. Amounts still differ.</p>}
    {differences.map(({ check, field, amount }, index) => <div className="summary-difference" key={index}>
      <h4>{check.section === 'wallet' ? 'Wallet' : 'Savings'} · {field === 'money_out' ? 'Money out' : 'Money in'} <span>Page {check.page}</span></h4>
      <dl>
        <div><dt>Listed transactions</dt><dd>{money(amount.extracted_minor)}</dd></div>
        <div><dt>Printed summary</dt><dd>{money(amount.printed_minor!)}</dd></div>
        <div className="difference-total"><dt>Difference</dt><dd>{money(Math.abs(amount.printed_minor! - amount.extracted_minor))}</dd></div>
      </dl>
      <p>The printed summary is {amount.printed_minor! > amount.extracted_minor ? 'higher' : 'lower'}. {usesPrintedTotals ? 'Headlines use the printed summary; detailed insights use the listed transactions.' : 'Totals and detailed insights use the listed transactions.'}</p>
    </div>)}
  </section>;
}
