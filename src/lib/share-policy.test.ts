import { afterEach, describe, expect, it, vi } from 'vitest';
import { summaryDifferenceReport } from '../test-fixtures';
import { demoReport } from './demo';
import { generateInsights } from './domain';
import { createShareImage } from './share';
import { getSharePolicy, SUMMARY_DIFFERENCE_DISCLOSURE } from './share-policy';
afterEach(() => vi.restoreAllMocks());

describe('sharing a recap with a printed-summary difference', () => {
  it('requires ordinary review for a clean report or unavailable printed totals', () => {
    expect(getSharePolicy(demoReport)).toBe('review');
    expect(getSharePolicy({ ...demoReport, quality: { ...demoReport.quality, warnings: [{ code: 'totals_unverified', message: 'Check totals manually.', page: null, row: null }] } })).toBe('review');
  });

  it('requires explicit acknowledgement for a money-only difference with complete counts', () => {
    const report = summaryDifferenceReport();
    expect(getSharePolicy(report)).toBe('acknowledge_summary_difference');
    expect(() => createShareImage(report, false)).toThrow(/Acknowledge/);
    expect(report.quality.reconciliation).toBe('failed');
  });

  it.each(['debit_count', 'credit_count'] as const)('blocks when %s is missing', field => {
    const report = summaryDifferenceReport();
    report.quality.summary_checks![0][field].printed = null;
    expect(getSharePolicy(report)).toBe('blocked');
  });

  it('accepts a printed zero count without treating it as missing', () => {
    const report = summaryDifferenceReport();
    report.transactions = report.transactions.filter(row => row.type === 'debit');
    report.insights = generateInsights(report.transactions);
    report.quality.summary_checks![0].credit_count = { printed: 0, extracted: 0 };
    report.quality.summary_checks![0].money_in = { printed_minor: 0, extracted_minor: 0 };
    expect(getSharePolicy(report)).toBe('acknowledge_summary_difference');
  });

  it('blocks opposite per-section count errors even when the grand count matches', () => {
    const report = summaryDifferenceReport();
    const first = report.quality.summary_checks![0];
    first.credit_count = { printed: 1, extracted: 0 };
    first.money_in = { printed_minor: 0, extracted_minor: 0 };
    report.quality.summary_checks!.push({ section: 'savings', page: 2, money_out: { printed_minor: 0, extracted_minor: 0 }, money_in: { printed_minor: 2000, extracted_minor: 2000 }, debit_count: { printed: 0, extracted: 0 }, credit_count: { printed: 0, extracted: 1 } });
    expect(getSharePolicy(report)).toBe('blocked');
  });

  it.each(['invalid_date', 'page_failed', 'orphan_description', 'count_mismatch', 'section_count_mismatch', 'invalid_total', 'unknown_issue'])('keeps %s blocking even with matching summary counts', code => {
    const report = summaryDifferenceReport();
    report.quality.warnings.push({ code, message: 'An issue needs review.', page: 1, row: null });
    expect(getSharePolicy(report)).toBe('blocked');
    expect(() => createShareImage(report, false, { acknowledgeSummaryDifference: true })).toThrow(/Resolve parsing and count issues/);
  });

  it('blocks mismatches without complete section evidence or coverage', () => {
    for (const mutate of [
      (report: ReturnType<typeof summaryDifferenceReport>) => { delete report.quality.summary_checks; },
      (report: ReturnType<typeof summaryDifferenceReport>) => { report.quality.summary_checks![0].money_in.printed_minor = null; },
      (report: ReturnType<typeof summaryDifferenceReport>) => { report.quality.summary_checks![0].money_in.extracted_minor = 1000; },
    ]) {
      const report = summaryDifferenceReport(); mutate(report);
      expect(getSharePolicy(report)).toBe('blocked');
    }
  });

  it('prints the disclosure on the PNG from report evidence and excludes private descriptions', () => {
    const fillText = vi.fn();
    const context = new Proxy({ fillText, measureText: () => ({ width: 100 }) }, { get: (target, key) => key in target ? target[key as keyof typeof target] : vi.fn() });
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/png;base64,synthetic');
    expect(createShareImage(summaryDifferenceReport(), false, { acknowledgeSummaryDifference: true })).toContain('data:image/png');
    const text = fillText.mock.calls.map(call => call[0]).join('\n');
    expect(text).toContain(SUMMARY_DIFFERENCE_DISCLOSURE);
    expect(text).toContain('TOTALS FROM THE PRINTED WALLET SUMMARY');
    expect(text).not.toContain('Synthetic private');
  });
});
