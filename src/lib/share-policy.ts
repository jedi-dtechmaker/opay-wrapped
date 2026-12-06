import type { WrapResult } from './types';
import { availableRecapScopes, getRecapTotals } from './recap';

export type SharePolicy = 'review' | 'acknowledge_summary_difference' | 'incomplete' | 'blocked';
const monetaryWarnings = new Set(['totals_mismatch', 'section_totals_mismatch', 'totals_unverified']);

/** A mismatch stays a mismatch; matching counts only permits an explicitly labelled recap. */
export function getSharePolicy(report: WrapResult): SharePolicy {
  const { quality, insights } = report;
  if (!report.transactions.length) return 'blocked';
  if (!report.recap_scope && availableRecapScopes(report).length > 1) return 'blocked';
  if (quality.reconciliation !== 'failed' && quality.warnings.every(warning => warning.code === 'totals_unverified')) return 'review';
  if (quality.reconciliation !== 'failed' || !quality.warnings.length || quality.warnings.some(warning => !monetaryWarnings.has(warning.code))) return 'incomplete';

  const checks = quality.summary_checks;
  if (!checks?.length || getRecapTotals(report).basis !== 'printed') return 'incomplete';
  let debits = 0, credits = 0, outgoing = 0, incoming = 0, differences = 0;
  for (const check of checks) {
    for (const count of [check.debit_count, check.credit_count]) {
      if (count.printed === null || !Number.isSafeInteger(count.printed) || count.printed < 0 || count.printed !== count.extracted) return 'incomplete';
    }
    for (const amount of [check.money_out, check.money_in]) {
      if (amount.printed_minor === null || !Number.isSafeInteger(amount.printed_minor) || amount.printed_minor < 0 || !Number.isSafeInteger(amount.extracted_minor) || amount.extracted_minor < 0) return 'incomplete';
      if (amount.printed_minor !== amount.extracted_minor) differences++;
    }
    debits += check.debit_count.extracted; credits += check.credit_count.extracted;
    outgoing += check.money_out.extracted_minor; incoming += check.money_in.extracted_minor;
  }
  // Check coverage as well as per-section counts, including zero counts.
  if (!differences || debits !== insights.debit_count || debits + credits !== insights.transaction_count || outgoing !== insights.total_spent_minor || incoming !== insights.total_received_minor) return 'incomplete';
  return 'acknowledge_summary_difference';
}

export const SUMMARY_DIFFERENCE_DISCLOSURE = 'DETAILS BASED ON LISTED TRANSACTIONS';
