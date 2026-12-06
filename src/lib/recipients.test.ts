import { describe, expect, it } from 'vitest';
import { extractRecipient, maskRecipientName, topRecipient } from './recipients';
import type { Transaction } from './types';

const debit = (description: string, amount_minor = -10_000, extra: Partial<Transaction> = {}): Transaction => ({
  date: '2026-01-01', description, amount_minor, category: 'transfers', type: 'debit', source_page: 1, source_row: 1, ...extra,
});

describe('conservative outgoing person recognition', () => {
  it.each([
    ['Transfer to JANE ADA DOE | Access Bank | 0123456789', 'Jane Ada Doe'],
    [' Transfer to   jane  ada doe | OPay | 0123456789 | lunch', 'Jane Ada Doe'],
    ['Transfer to Jane Ada Doe | OPay | 0123456789 | ref: 9876543210', 'Jane Ada Doe'],
    ['NIP Transfer to Jane Doe - Zenith Bank - 0123456789', 'Jane Doe'],
    ['Bank transfer to Mrs. Jane Doe (GTBank 0123456789)', 'Jane Doe'],
    ['Transferred to Ada O’NEIL / Kuda / 0123456789', "Ada O'Neil"],
    ['P2P Transfer to Jane Doe Account: 0123456789', 'Jane Doe'],
    ['Sent to Jane Doe Ref: 0123456789012345', 'Jane Doe'],
    ['Transfer to Jane Doe 0123456789', 'Jane Doe'],
    ['Transfer to ÉMMA ADA-NWOKE | OPay | 0123456789', 'Émma Ada-Nwoke'],
    ['Transfer to Jane Doe |', 'Jane Doe'],
  ])('extracts a name without financial metadata: %s', (description, expected) => {
    expect(extractRecipient(description)).toBe(expected);
    expect(extractRecipient(description)).not.toMatch(/\d/);
  });

  it.each([
    'Transfer from Jane Doe | OPay | 0123456789',
    'Refund from Jane Doe',
    'Payment to Jane Doe',
    'Jane Doe 0123456789',
    'Transfer to OWealth savings',
    'Transfer to Self Account',
    'Transfer to MTN Nigeria | OPay | 0123456789',
    'Transfer to Jane Doe Limited | OPay | 0123456789',
    'Transfer to Jane Doe Restaurant | OPay | 0123456789',
    'Transfer to Chicken Republic | OPay | 0123456789',
    'Transfer to Jane Doe Card Purchase',
    'Transfer to Jane Doe Service Charge',
    'Transfer to 0123456789',
    'Transfer to JANE2 DOE | OPay | 0123456789',
    'Transfer to Jane Doe <script>',
    'Transfer to Jane',
    'Transfer to Jane Ada Doe With Many Extra Words',
  ])('keeps uncertain or non-person descriptions out: %s', description => expect(extractRecipient(description)).toBeNull());
});

describe('top recipient', () => {
  it('ranks total sent ahead of frequency and merges whitespace/case variants', () => {
    const transactions = [
      debit('Transfer to Jane Doe | OPay | 0123456789', -20_000),
      debit('Transfer to JANE DOE | OPay | 0123456789', -30_000),
      ...Array.from({ length: 3 }, () => debit('Transfer to Ada Obi | OPay | 0987654321', -10_000)),
    ];
    expect(topRecipient(transactions)).toEqual({ name: 'Jane Doe', amount_minor: 50_000, count: 2 });
  });

  it('excludes credits, misclassified service purchases, savings, and businesses', () => {
    expect(topRecipient([
      debit('Transfer to Jane Doe | OPay | 0123456789', 999_999, { type: 'credit', category: 'income' }),
      debit('Transfer to Jane Doe | OPay | 0123456789', -999_999, { category: 'airtime_data' }),
      debit('Transfer to OWealth Savings', -999_999),
      debit('Transfer to Jane Doe Limited | OPay | 0123456789', -999_999),
      debit('Transfer to Ada Obi | OPay | 0987654321', -10_000),
    ])).toEqual({ name: 'Ada Obi', amount_minor: 10_000, count: 1 });
  });

  it('breaks equal amount ties by count, then name', () => {
    expect(topRecipient([
      debit('Transfer to Zoe Doe', -20_000), debit('Transfer to Jane Doe', -10_000), debit('Transfer to Jane Doe', -10_000),
      debit('Transfer to Ada Obi', -10_000), debit('Transfer to Ada Obi', -10_000),
    ])).toEqual({ name: 'Ada Obi', amount_minor: 20_000, count: 2 });
  });

  it('has no inferred winner for unknown descriptions', () => expect(topRecipient([debit('Transfer to 0123456789')])).toBeNull());

  it('rejects unsafe recipient aggregates', () => expect(() => topRecipient([
    debit('Transfer to Jane Doe', -Number.MAX_SAFE_INTEGER), debit('Transfer to Jane Doe', -1),
  ])).toThrow(/safe range/));
});

it('masks share names and never preserves account metadata', () => {
  expect(maskRecipientName('Jane Ada Doe')).toBe('J. A. D.');
  expect(maskRecipientName("Ada O'Neil")).toBe('A. O.');
  expect(maskRecipientName('Jane Doe 0123456789')).toBe('Your top recipient');
  expect(maskRecipientName('')).toBe('Your top recipient');
});
