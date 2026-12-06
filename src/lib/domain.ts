import { StatementError, type Category, type Insights, type Transaction } from './types';

export function parseAmount(value: string, allowZero = false): number {
  let text = value.normalize('NFKC').replace(/−/g, '-').trim();
  const parentheses = text.startsWith('(') && text.endsWith(')');
  if (parentheses) text = text.slice(1, -1).trim();
  const match = /^([+-])?\s*(NGN|₦)?\s*([+-])?\s*((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?)\s*(NGN)?$/i.exec(text);
  if (!match || (match[1] && match[3]) || (parentheses && (match[1] || match[3])) || (match[2] && match[5])) {
    throw new StatementError('invalid_amount', 'An amount could not be interpreted.');
  }
  const [whole, fraction = ''] = match[4].replace(/,/g, '').split('.');
  if (whole.length > 16) throw new StatementError('amount_range', 'An amount exceeds the safe range.');
  let kobo = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0'));
  if (parentheses || (match[1] || match[3]) === '-') kobo = -kobo;
  if (kobo > BigInt(Number.MAX_SAFE_INTEGER) || kobo < BigInt(Number.MIN_SAFE_INTEGER)) {
    throw new StatementError('amount_range', 'An amount exceeds the safe range.');
  }
  if (kobo === 0n && !allowZero) throw new StatementError('zero_amount', 'A zero-value row was excluded.');
  return Number(kobo);
}

export function parseDate(value: string): string {
  let input = value.trim();
  const named = /^(\d{1,2})\s+([A-Za-z]{3})\s+(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/.exec(input);
  if (named) {
    const month = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'].indexOf(named[2].toLowerCase()) + 1;
    input = `${named[1].padStart(2, '0')}/${String(month).padStart(2, '0')}/${named[3]}${named[4] ? ` ${named[4].padStart(2, '0')}:${named[5]}:${named[6] ?? '00'}` : ''}`;
  }
  const match = /^(\d{2})\/(\d{2})\/(\d{4})(?:\s+(\d{2}):(\d{2})(?::(\d{2}))?)?$/.exec(input);
  if (!match) throw new StatementError('invalid_date', 'A transaction date could not be interpreted.');
  const [, dd, mm, yyyy, hh = '00', minutes = '00', seconds = '00'] = match;
  const year = Number(yyyy), month = Number(mm), day = Number(dd);
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  date.setUTCHours(0, 0, 0, 0);
  if (year < 1900 || year > 2100 || date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day || +hh > 23 || +minutes > 59 || +seconds > 59) {
    throw new StatementError('invalid_date', 'A transaction date could not be interpreted.');
  }
  return `${yyyy}-${mm}-${dd}`;
}

const rules: [Category, RegExp][] = [
  ['fees', /\b(fee|fees|levy|stamp duty|service charge|vat)\b/i],
  ['transfers', /\b(transfer|transferred|nip|p2p|owealth|savings?|auto[- ]?save)\b/i],
  ['airtime_data', /\b(airtime|data bundle|mobile data|recharge|mtn|airtel|glo|9mobile)\b/i],
  ['bills', /\b(electricity|utility|utilities|dstv|gotv|startimes|ikedc|ekedc|aedc|phcn|water bill)\b/i],
  ['transport', /\b(uber|bolt|taxify|transport|bus fare|fuel|petrol|diesel)\b/i],
  ['food', /\b(restaurant|food|cafe|coffee|chicken republic|kilimanjaro|grocer(?:y|ies)|supermarket)\b/i],
  ['shopping', /\b(jumia|konga|shopping|clothing|fashion|electronics)\b/i],
];
export function categorize(description: string, amount: number): Category {
  if (amount > 0) return 'income'; // Internal legacy bucket name; UI calls every credit "Money in".
  return rules.find(([, pattern]) => pattern.test(description))?.[0] ?? 'other';
}

function add(a: number, b: number): number {
  const sum = a + b;
  if (!Number.isSafeInteger(sum)) throw new StatementError('amount_range', 'Aggregated amounts exceed the safe range.');
  return sum;
}

export function generateInsights(transactions: Transaction[]): Insights {
  let outgoing = 0, incoming = 0, debitCount = 0;
  let biggest: Transaction | null = null;
  const categories = new Map<Category, number>();
  const months = new Map<string, { count: number; amount: number }>();
  for (const tx of transactions) {
    if (!Number.isSafeInteger(tx.amount_minor) || tx.amount_minor === 0 || (tx.amount_minor < 0 ? 'debit' : 'credit') !== tx.type) {
      throw new StatementError('invalid_transaction', 'A normalized transaction is invalid.');
    }
    const month = tx.date.slice(0, 7);
    const entry = months.get(month) ?? { count: 0, amount: 0 };
    entry.count++;
    if (tx.amount_minor < 0) {
      debitCount++;
      const amount = -tx.amount_minor;
      outgoing = add(outgoing, amount);
      entry.amount = add(entry.amount, amount);
      categories.set(tx.category, add(categories.get(tx.category) ?? 0, amount));
      if (!biggest || tx.amount_minor < biggest.amount_minor) biggest = tx;
    } else incoming = add(incoming, tx.amount_minor);
    months.set(month, entry);
  }
  const categorySpend = [...categories].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const busiest = [...months].sort((a, b) => b[1].count - a[1].count || a[0].localeCompare(b[0]))[0];
  const dates = transactions.map(tx => tx.date).sort();
  return {
    period_start: dates[0] ?? null, period_end: dates.at(-1) ?? null,
    total_spent_minor: outgoing, total_received_minor: incoming,
    net_flow_minor: add(incoming, -outgoing), transaction_count: transactions.length,
    debit_count: debitCount,
    top_category: categorySpend[0] ? { category: categorySpend[0][0], amount_minor: categorySpend[0][1] } : null,
    busiest_month: busiest ? { month: busiest[0], count: busiest[1].count } : null,
    biggest_expense: biggest ? { date: biggest.date, amount_minor: -biggest.amount_minor, category: biggest.category } : null,
    monthly_spend: [...months].sort(([a], [b]) => a.localeCompare(b)).map(([month, item]) => ({ month, amount_minor: item.amount })),
    category_spend: categorySpend.map(([category, amount_minor]) => ({ category, amount_minor })),
  };
}
