import { useState } from 'react';
import { categoryLabel, dateLabel, money } from '../lib/format';
import type { Transaction } from '../lib/types';

export function TransactionReview({ transactions }: { transactions: Transaction[] }) {
  const [page, setPage] = useState(0);
  const pages = Math.ceil(transactions.length / 50);
  return <details className="transactions-review">
    <summary>Review extracted transactions ({transactions.length})</summary>
    <p>Amounts are signed. Source rows refer to text lines in the PDF. Review every page before sharing.</p>
    <div className="table-scroll" tabIndex={0} role="region" aria-label="Extracted transactions"><table>
      <thead><tr><th>Date</th><th>Description</th><th>Category</th><th>Amount</th><th>Source</th></tr></thead>
      <tbody>{transactions.slice(page * 50, (page + 1) * 50).map((tx, index) => <tr key={index}><td>{dateLabel(tx.date)}</td><td>{tx.description}</td><td>{categoryLabel(tx.category)}</td><td>{money(tx.amount_minor)}</td><td>Page {tx.source_page}, line {tx.source_row}</td></tr>)}</tbody>
    </table></div>
    {pages > 1 && <nav className="story-navigation" aria-label="Transaction pages"><button className="button quiet" disabled={!page} onClick={() => setPage(page - 1)}>Previous rows</button><span>Page {page + 1} of {pages}</span><button className="button quiet" disabled={page === pages - 1} onClick={() => setPage(page + 1)}>Next rows</button></nav>}
  </details>;
}
