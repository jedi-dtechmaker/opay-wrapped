import { generateInsights } from './domain';
import type { RecapScope, WrapResult } from './types';

const summaryWarningCodes = new Set(['totals_mismatch', 'section_totals_mismatch', 'section_count_mismatch', 'count_mismatch', 'totals_unverified']);

export function availableRecapScopes(report: WrapResult): RecapScope[] {
  const tagged = new Set(report.transactions.map(transaction => transaction.account_section).filter(Boolean));
  if (tagged.size) return (['wallet', 'savings'] as const).filter(scope => tagged.has(scope));
  // Older/hand-built single-account results are unambiguous; mixed untagged rows are not.
  const summaries = new Set(report.quality.summary_checks?.map(check => check.section));
  return summaries.size === 1 ? [...summaries] : ['statement'];
}

export function selectRecapReport(source: WrapResult, requested?: RecapScope): WrapResult {
  const scopes = availableRecapScopes(source);
  const scope = requested && scopes.includes(requested) ? requested : scopes[0];
  if (scope === 'statement') return { ...source, recap_scope: scope };
  const tagged = source.transactions.some(transaction => transaction.account_section !== undefined);
  const transactions = tagged ? source.transactions.filter(transaction => transaction.account_section === scope) : source.transactions;
  const insights = generateInsights(transactions);
  const checks = source.quality.summary_checks?.filter(check => check.section === scope) ?? [];
  const warnings = source.quality.warnings.filter(warning => !summaryWarningCodes.has(warning.code));
  if (tagged && source.transactions.some(transaction => transaction.account_section === undefined)) warnings.push({ code: 'unscoped_rows', message: 'Some transactions could not be assigned to an account section.', page: null, row: null });
  if (checks.length > 1) warnings.push({ code: 'ambiguous_summary', message: 'Multiple printed summaries describe this account. Select a statement with one summary per account.', page: null, row: null });
  let reconciliation: WrapResult['quality']['reconciliation'] = 'not_available';
  let moneyMismatch = false, countMismatch = false;
  for (const check of checks) {
    const amounts = [check.money_out, check.money_in];
    const counts = [check.debit_count, check.credit_count];
    if (amounts.some(amount => amount.printed_minor !== null && amount.printed_minor !== amount.extracted_minor)) {
      moneyMismatch = true;
      warnings.push({ code: 'section_totals_mismatch', message: `The ${scope} summary differs from its listed transactions. Headline totals use the printed summary.`, page: check.page, row: null });
    }
    if (counts.some(count => count.printed !== null && count.printed !== count.extracted)) {
      countMismatch = true;
      warnings.push({ code: 'section_count_mismatch', message: `The ${scope} transaction counts do not match the printed summary.`, page: check.page, row: null });
    }
  }
  if (checks.length && checks.every(check => check.money_out.printed_minor !== null && check.money_in.printed_minor !== null)) {
    reconciliation = moneyMismatch || countMismatch ? 'failed' : 'passed';
    if (reconciliation === 'failed') warnings.push({ code: 'totals_mismatch', message: 'Printed summary checks differ from the listed transactions.', page: null, row: null });
  } else warnings.push({ code: 'totals_unverified', message: 'Printed account totals were unavailable. Headline totals use the listed transactions.', page: null, row: null });
  return { ...source, transactions, insights, recap_scope: scope, quality: { ...source.quality, warnings, summary_checks: checks, reconciliation, status: warnings.length ? 'needs_review' : 'ok' } };
}

/** Printed totals are authoritative for the headline, never added to listed totals. */
export function getRecapTotals(report: WrapResult) {
  const scopes = availableRecapScopes(report);
  const scope = report.recap_scope ?? (scopes.length === 1 ? scopes[0] : 'statement');
  const checks = report.quality.summary_checks?.filter(check => check.section === scope) ?? [];
  // A single printed account summary has a clear scope. Ambiguous duplicates need review.
  const summary = checks.length === 1 ? checks[0] : null;
  const out = summary?.money_out.printed_minor, incoming = summary?.money_in.printed_minor;
  const printed = out != null && incoming != null && Number.isSafeInteger(out) && Number.isSafeInteger(incoming) && out >= 0 && incoming >= 0;
  const money_out_minor = printed ? out : report.insights.total_spent_minor;
  const money_in_minor = printed ? incoming : report.insights.total_received_minor;
  const label = scope === 'wallet' ? 'Wallet account' : scope === 'savings' ? 'Savings account' : 'Statement';
  return { money_out_minor, money_in_minor, net_flow_minor: money_in_minor - money_out_minor, basis: printed ? 'printed' as const : 'listed' as const, scope, label };
}
