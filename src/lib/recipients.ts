import { StatementError, type Transaction } from './types';

export type RecipientInsight = { name: string; amount_minor: number; count: number };

// This deliberately requires an outgoing transfer label. A narration mentioning
// a person's name is not enough evidence that the person received the money.
const outgoingTransfer = /^(?:(?:bank|nip|p2p)\s+)?(?:transfer(?:red)?\s+to|sent\s+to)\s*:?\s+(.+)$/i;
const nonPerson = /\b(?:owealth|savings?|auto[- ]?save|self|own\s+account|airtime|recharge|data\s+bundle|mtn|airtel|glo|9mobile|dstv|gotv|startimes|electricity|utility|utilities|fee|fees|levy|stamp\s+duty|merchant|purchase|pos|card|limited|ltd|llc|plc|inc|enterprise|enterprises|ventures?|services?|stores?|supermarket|restaurant|foods?|cafe|hotel|hospital|school|church|ministry|association|foundation|cooperative|company|business|bank|microfinance|mfb|fintech|payments?|technologies|technology|telecom|communication|logistics|oil|gas|petroleum|trading|global|resources|holdings|international|investment|investments)\b/i;
const knownMerchant = /\b(?:chicken\s+republic|shoprite|jumia|konga|paystack|flutterwave|bet9ja|sportybet|cowrywise|piggyvest)\b/i;
const bankSuffix = /\s*(?:[-–—,/(]\s*|\s+bank\s*:\s*)(?:access(?:\s+bank)?|ecobank|fcmb|fidelity(?:\s+bank)?|first\s+bank|gtbank|gtb|guaranty\s+trust(?:\s+bank)?|kuda(?:\s+mfb)?|moniepoint(?:\s+mfb)?|opay|palmpay|polaris(?:\s+bank)?|stanbic\s+ibtc(?:\s+bank)?|sterling(?:\s+bank)?|union(?:\s+bank)?|united\s+bank\s+for\s+africa|uba|unity(?:\s+bank)?|wema(?:\s+bank)?|zenith(?:\s+bank)?|providus(?:\s+bank)?|keystone(?:\s+bank)?|jaiz(?:\s+bank)?)\b.*$/i;

/** Returns only an explicit person-shaped transfer recipient; unknowns stay null. */
export function extractRecipient(description: string): string | null {
  const text = description.normalize('NFKC').replace(/[\u200B-\u200D\uFEFF]/g, '').replace(/\s+/g, ' ').trim();
  const match = outgoingTransfer.exec(text);
  if (!match) return null;

  // OPay exports use: Transfer to NAME | BANK | ACCOUNT [| NARRATION].
  // Never retain those later fields: they can contain financial identifiers.
  let candidate = match[1].split('|', 1)[0].trim();
  candidate = candidate.replace(bankSuffix, '')
    .replace(/\s+(?:acct|account|a\/c|bank|ref(?:erence)?|narration)\s*[:#].*$/i, '')
    .replace(/\s*[:/-]?\s+\d{6,}.*$/, '')
    .replace(/^(?:mr|mrs|ms|miss|dr|chief)\.?\s+/i, '')
    .replace(/[’‘]/g, "'").replace(/[–—]/g, '-').replace(/,/g, ' ')
    .replace(/\s+/g, ' ').trim();

  if (candidate.length > 80 || nonPerson.test(candidate) || knownMerchant.test(candidate) || !/^[\p{L}][\p{L}\p{M}' -]*$/u.test(candidate)) return null;
  const words = candidate.split(' ');
  if (words.length < 2 || words.length > 5 || words.some(word => !/\p{L}/u.test(word))) return null;
  return candidate.toLocaleLowerCase('en-NG').replace(/(^|[\s'-])(\p{L})/gu, (_, separator: string, letter: string) => separator + letter.toLocaleUpperCase('en-NG'));
}

/** Rank people by the amount sent, then count and name for reproducible ties. */
export function topRecipient(transactions: readonly Transaction[]): RecipientInsight | null {
  const recipients = new Map<string, RecipientInsight>();
  for (const transaction of transactions) {
    if (transaction.type !== 'debit' || transaction.amount_minor >= 0 || !['transfers', 'other'].includes(transaction.category)) continue;
    const name = extractRecipient(transaction.description);
    if (!name) continue;
    const recipient = recipients.get(name) ?? { name, amount_minor: 0, count: 0 };
    const total = recipient.amount_minor - transaction.amount_minor;
    if (!Number.isSafeInteger(total)) throw new StatementError('amount_range', 'Recipient totals exceed the safe range.');
    recipient.amount_minor = total;
    recipient.count++;
    recipients.set(name, recipient);
  }
  return [...recipients.values()].sort((a, b) => b.amount_minor - a.amount_minor || b.count - a.count || a.name.localeCompare(b.name, 'en-NG'))[0] ?? null;
}

/** Share images use initials unless the owner explicitly reveals the name. */
export function maskRecipientName(name: string): string {
  const words = name.normalize('NFKC').trim().split(/\s+/).filter(Boolean);
  if (!words.length || words.length > 5 || words.some(word => !/^[\p{L}\p{M}'-]+$/u.test(word))) return 'Your top recipient';
  return words.map(word => `${Array.from(word)[0].toLocaleUpperCase('en-NG')}.`).join(' ');
}
