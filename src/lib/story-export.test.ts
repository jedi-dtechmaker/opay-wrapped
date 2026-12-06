import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { summaryDifferenceReport } from '../test-fixtures';
import { demoReport } from './demo';
import { generateInsights } from './domain';
import { createShareImage, createStoryImage } from './share';
import { connectionSpend, STORY_COUNT } from './story';
import type { WrapResult } from './types';

let fillText: ReturnType<typeof vi.fn>, canvases: HTMLCanvasElement[];
beforeEach(() => {
  fillText = vi.fn(); canvases = [];
  const context = new Proxy({ fillText, measureText: (value: string) => ({ width: value.length * 13 }) }, {
    get: (target, key) => key in target ? target[key as keyof typeof target] : vi.fn(),
  });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
    canvases.push(this); return context as unknown as CanvasRenderingContext2D;
  } as unknown as typeof HTMLCanvasElement.prototype.getContext);
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/png;base64,synthetic');
});
afterEach(() => vi.restoreAllMocks());
const drawnText = () => fillText.mock.calls.map(call => call[0]).join('\n');

function withRecipients(): WrapResult {
  const report = structuredClone(demoReport);
  report.transactions = report.transactions.filter(transaction => transaction.category !== 'transfers');
  for (const [name, amount] of [['Ada Okafor', -750_000], ['Ada Okafor', -450_000], ['Tunde Bello', -100_000]] as const) {
    report.transactions.push({ date: '2026-06-20', description: `Transfer to ${name} | OPay | 0123456789 | private narration`, amount_minor: amount, category: 'transfers', type: 'debit', source_page: 1, source_row: 90 });
  }
  report.insights = generateInsights(report.transactions);
  return report;
}

describe('individual story PNG exports', () => {
  it('renders each of the eight chapters at full portrait resolution with distinct content', () => {
    const expected = ['YOUR MONEY, REPLAYED', 'THE MONEY WAS MOVING', 'YOU KEPT THE NETWORK BUSY', 'WHERE IT ALL WENT', 'THE PLOT TWIST', 'YOUR FAVOURITE MONEY MOVE', 'YOUR MONEY PERSONALITY', 'THAT’S A WRAP'];
    expect(STORY_COUNT).toBe(8);
    const chapters: string[] = [];
    for (let index = 0; index < STORY_COUNT; index++) {
      fillText.mockClear();
      expect(createStoryImage(withRecipients(), index, true)).toBe('data:image/png;base64,synthetic');
      const text = drawnText(); chapters.push(text);
      expect(text).toContain(expected[index]);
      expect(text).toContain(`${String(index + 1).padStart(2, '0')}/08`);
      expect(text).toContain('FICTIONAL DEMO STATISTICS');
      expect(text).not.toContain('0123456789');
      expect(text).not.toContain('private narration');
      expect(text).not.toContain('Transfer to');
    }
    expect(new Set(chapters).size).toBe(8);
    expect(canvases).toHaveLength(8);
    expect(canvases.every(canvas => canvas.width === 1080 && canvas.height === 1528)).toBe(true);
  });

  it('hides the recipient name by default and reveals it only on explicit request', () => {
    const report = withRecipients();
    createStoryImage(report, 5);
    expect(drawnText()).toContain('A. O.');
    expect(drawnText()).not.toContain('Ada Okafor');
    expect(drawnText()).toContain('2 transfers');
    expect(drawnText()).toContain('₦12K');
    fillText.mockClear();
    createStoryImage(report, 5, false, { showRecipientName: true });
    expect(drawnText()).toContain('Ada Okafor');
    expect(drawnText()).not.toContain('0123456789');
    expect(drawnText()).not.toContain('private narration');
  });

  it('includes the chosen owner name and separate connection totals in the image', () => {
    createStoryImage(demoReport, 2);
    expect(drawnText()).toContain('THE MONEY STORY OF Tomi Bello');
    expect(drawnText()).toContain('DATA SPEND');
    expect(drawnText()).toContain('₦12,000');
    expect(drawnText()).toContain('AIRTIME SPEND');
    expect(drawnText()).toContain('₦21,000');
  });

  it('excludes ambiguous recharges and credits from the separate connection totals', () => {
    const report = structuredClone(demoReport);
    const sample = report.transactions.find(tx => tx.description === 'MTN airtime')!;
    report.transactions.push({ ...sample, description: 'MTN recharge', amount_minor: -50000 });
    report.transactions.push({ ...sample, description: 'MTN airtime data bundle', amount_minor: -20000 });
    report.transactions.push({ ...sample, description: 'MTN data bundle refund', amount_minor: 10000, type: 'credit' });
    expect(connectionSpend(report)).toEqual({ data: 1200000, airtime: 2100000, unspecified: 70000 });
  });

  it('renders an honest empty-recipient state without inferring names', () => {
    const report = structuredClone(demoReport);
    report.transactions = report.transactions.filter(transaction => transaction.category !== 'transfers');
    report.insights = generateInsights(report.transactions);
    createStoryImage(report, 5);
    expect(drawnText()).toContain('A mystery this time.');
    expect(drawnText()).toContain('No names guessed.');
  });

  it('uses printed wallet money totals without adding them to listed totals', () => {
    const report = summaryDifferenceReport();
    createStoryImage(report, 1, false, { acknowledgeSummaryDifference: true });
    const text = drawnText();
    expect(text.split('\n')).toContain('₦12');
    expect(text.split('\n')).not.toContain('₦22');
    expect(text).toContain('TOTALS FROM THE PRINTED WALLET SUMMARY');
    expect(text).toContain('DETAILS BASED ON LISTED TRANSACTIONS');
    expect(text).not.toContain('BASED ON LISTED TRANSACTIONS · PRINTED TOTALS DIFFER');
  });

  it('labels the source when the statement has no printed summary', () => {
    createStoryImage(demoReport, 1);
    expect(drawnText()).toContain('TOTALS FROM LISTED TRANSACTIONS');
    expect(drawnText()).not.toContain('TOTALS FROM THE PRINTED');
  });

  it('retains exact monetary totals alongside abbreviated money headlines', () => {
    const report = summaryDifferenceReport();
    report.quality.summary_checks![0].money_out.printed_minor = 1_234_567_891;
    for (const index of [1, 7]) {
      fillText.mockClear();
      createStoryImage(report, index, false, { acknowledgeSummaryDifference: true });
      expect(drawnText().split('\n')).toContain('₦12,345,678.91');
      expect(drawnText().split('\n')).toContain('₦12.35M');
    }
  });

  it('labels listed story details even when printed totals reconcile', () => {
    const report = summaryDifferenceReport();
    report.quality.summary_checks![0].money_out.printed_minor = 1000;
    report.quality = { ...report.quality, status: 'ok', reconciliation: 'passed', warnings: [] };
    createStoryImage(report, 3);
    expect(drawnText()).toContain('TOTALS FROM THE PRINTED WALLET SUMMARY');
    expect(drawnText()).toContain('DETAILS BASED ON LISTED TRANSACTIONS');
  });

  it('keeps the existing summary renderer pointed at the closing chapter', () => {
    createShareImage(demoReport, false);
    expect(drawnText()).toContain('08/08');
    expect(drawnText()).toContain('THAT’S A WRAP');
    expect(drawnText()).toContain('NEXT MONEY ERA.');
  });

  it.each([-1, 8, 0.5, NaN, Infinity])('rejects invalid story index %s before drawing', index => {
    expect(() => createStoryImage(demoReport, index)).toThrow(/valid story/);
    expect(canvases).toHaveLength(0);
  });

  it('requires acknowledgement for printed summary differences', () => {
    expect(() => createStoryImage(summaryDifferenceReport(), 3)).toThrow(/Acknowledge/);
    expect(canvases).toHaveLength(0);
  });

  it('downloads each incomplete story without including the page notice', () => {
    const report = structuredClone(demoReport);
    report.quality.warnings.push({ page: 1, row: 2, code: 'invalid_date', message: 'A row was excluded.' });
    for (let index = 0; index < STORY_COUNT; index++) {
      fillText.mockClear();
      expect(createStoryImage(report, index)).toContain('data:image/png');
      expect(drawnText()).not.toMatch(/transactions may (?:be missing|not have been detected)/i);
    }
  });

  it('reports an unavailable canvas cleanly', () => {
    vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValue(null);
    expect(() => createStoryImage(demoReport, 0)).toThrow(/could not create the image/);
  });
});
