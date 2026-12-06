/** A conservative, header-anchored text-layout adapter. Calibrate against redacted OPay PDFs. */
import { categorize, generateInsights, parseAmount, parseDate } from './domain';
import { StatementError, type ParseWarning, type SummaryCheck, type Transaction, type WrapResult } from './types';

export type TextSpan = { text: string; x: number; y: number; width: number; height: number };
type Line = { y: number; spans: TextSpan[] };
type Field = 'date' | 'value_date' | 'description' | 'amount' | 'debit' | 'credit' | 'balance' | 'reference' | 'status' | 'channel' | 'type' | 'serial';
type Column = { field: Field; x: number; end: number; left: number; right: number };
const aliases: Record<string, Field> = {
  date: 'date', 'transaction date': 'date', 'date time': 'date', 'date and time': 'date',
  'trans time': 'date', 'transaction time': 'date', 'value date': 'value_date',
  description: 'description', narration: 'description', details: 'description', remarks: 'description',
  'transaction details': 'description', 'transaction description': 'description',
  amount: 'amount', 'amount ngn': 'amount', 'transaction amount': 'amount',
  debit: 'debit', 'debit amount': 'debit', withdrawal: 'debit', 'money out': 'debit',
  'debit ngn': 'debit', 'credit ngn': 'credit',
  credit: 'credit', 'credit amount': 'credit', deposit: 'credit', 'money in': 'credit',
  balance: 'balance', 'balance ngn': 'balance', 'account balance': 'balance',
  'balance after': 'balance', 'balance after ngn': 'balance', channel: 'channel',
  reference: 'reference', 'transaction reference': 'reference', 'transaction id': 'reference',
  status: 'status', type: 'type', 'transaction type': 'type', 's n': 'serial', 's no': 'serial',
};
const normal = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const text = (line: Line) => line.spans.map(span => span.text).join(' ').replace(/\s+/g, ' ').trim();

// Account details are often arranged as labels and values in separate PDF text
// items, sometimes with several fields on the same line or on the line below.
const nameLabel = /(?:^|\s)(?:account\s*(?:holder(?:\s*name)?|name)|customer\s*name|name)\b\s*[:：-]?\s*/i;
const nextAccountField = /\s+\b(?:account\s*(?:number|no\.?|type|status)|customer\s*(?:id|number)|phone(?:\s*number)?|mobile(?:\s*number)?|statement\s*(?:period|date)|date\s*(?:range|generated)|address|email|currency)\b\s*[:：-]?/i;
function validAccountName(value: string): string | undefined {
  const candidate = value.split(nextAccountField)[0].replace(/^[\s:：-]+|[\s:：-]+$/g, '').replace(/\s+/g, ' ');
  if (candidate.length > 80 || !/^[\p{L}\p{M}][\p{L}\p{M} .'-]*$/u.test(candidate)) return;
  const words = candidate.split(/\s+/);
  if (words.length < 2 || words.length > 8 || /\b(?:account|statement|customer|number|wallet|savings|address|email|phone|balance|summary)\b/i.test(candidate)) return;
  return candidate;
}

function accountNameFromHeader(lines: Line[]): string | undefined {
  for (const [index, line] of lines.entries()) {
    if (header(line)) break;
    const content = text(line);
    const match = nameLabel.exec(content);
    if (!match) continue;
    const inline = validAccountName(content.slice(match.index + match[0].length));
    if (inline) return inline;

    // For a label above its value, read only the value in the same column.
    const below = lines[index + 1];
    if (!below || line.y - below.y > Math.max(30, ...line.spans.map(span => span.height * 4))) continue;
    const labelIndex = line.spans.findIndex(span => /\b(?:name|holder)\b/i.test(span.text));
    const label = line.spans[labelIndex];
    if (!label) continue;
    const preceding = line.spans[labelIndex - 1];
    const left = preceding && /^(?:account|customer)\s*$/i.test(preceding.text) ? preceding.x : label.x;
    const otherLabel = line.spans.find(span => span.x > label.x + label.width + 3 && /\b(?:account|customer|phone|mobile|statement|date|address|email|currency)\b/i.test(span.text));
    const value = below.spans.filter(span => span.x >= left - 4 && (!otherLabel || span.x < otherLabel.x - 2)).map(span => span.text).join(' ');
    const candidate = validAccountName(value);
    if (candidate) return candidate;
  }
}

export function groupLines(spans: TextSpan[]): Line[] {
  // Sort once and scan. Avoid O(n²) searches for large pages.
  const sorted = [...spans].filter(s => s.text.trim()).sort((a, b) => b.y - a.y || a.x - b.x);
  const lines: Line[] = [];
  for (const span of sorted) {
    let line = lines.at(-1);
    if (!line || Math.abs(line.y - span.y) > 2.5) { line = { y: span.y, spans: [] }; lines.push(line); }
    line.spans.push(span);
  }
  for (const line of lines) line.spans.sort((a, b) => a.x - b.x);
  return lines;
}

function header(line: Line): Column[] | null {
  const found: Omit<Column, 'left' | 'right'>[] = [];
  for (let i = 0; i < line.spans.length; i++) {
    for (let length = Math.min(3, line.spans.length - i); length >= 1; length--) {
      const chunk = line.spans.slice(i, i + length);
      // Join split words only inside one header label, never across a large column gap.
      if (chunk.some((s, index) => index && s.x - (chunk[index - 1].x + chunk[index - 1].width) > 15)) continue;
      const field = aliases[normal(chunk.map(s => s.text).join(' '))];
      if (!field) continue;
      if (found.some(item => item.field === field)) return null;
      found.push({ field, x: chunk[0].x, end: chunk.at(-1)!.x + chunk.at(-1)!.width });
      i += length - 1;
      break;
    }
  }
  const fields = new Set(found.map(column => column.field));
  const signed = fields.has('amount') && !fields.has('debit') && !fields.has('credit');
  const separated = fields.has('debit') && fields.has('credit') && !fields.has('amount');
  if (!fields.has('date') || !fields.has('description') || (!signed && !separated)) return null;
  return found.map((column, index) => ({
    ...column,
    left: index === 0 ? column.x - 15 : (found[index - 1].end + column.x) / 2,
    right: index === found.length - 1 ? Infinity : (column.end + found[index + 1].x) / 2,
  }));
}

function cellsFor(line: Line, columns: Column[]): Partial<Record<Field, string>> {
  const cells: Partial<Record<Field, string>> = {};
  for (const span of line.spans) {
    const column = columns.find(c => span.x >= c.left && span.x < c.right);
    if (column) cells[column.field] = `${cells[column.field] ?? ''} ${span.text}`.trim();
  }
  return cells;
}

function rowAmount(cells: Partial<Record<Field, string>>): number {
  if ('amount' in cells) return parseAmount(cells.amount ?? '');
  const read = (value = '') => /^(?:\s*|[-—–]+)$/.test(value) ? 0 : parseAmount(value, true);
  const debit = read(cells.debit), credit = read(cells.credit);
  if (credit < 0 || (debit !== 0 && credit !== 0)) throw new StatementError('ambiguous_amount', 'A row has conflicting debit and credit values.');
  if (debit) return -Math.abs(debit);
  if (credit) return credit;
  throw new StatementError('invalid_amount', 'A row has no valid nonzero amount.');
}

const dateCandidate = (value = '') => /^(?:\d{1,2}\/\d{1,2}\/|\d{1,2}\s+[A-Za-z]{3}\s+\d{4})/.test(value);
const opayColumns = (columns: Column[]) => ['date', 'value_date', 'description', 'debit', 'credit', 'balance', 'channel', 'reference'].every(field => columns.some(column => column.field === field));
type DescriptionBlock = { parts: string[]; top: number; bottom: number; height: number; row: number };
type OpaySummary = { totals: Map<'in' | 'out', number>; counts: Map<'debit' | 'credit', number>; start: number; section: 'wallet' | 'savings'; page: number };

export class StatementAccumulator {
  private accountHolderName: string | undefined;
  private transactions: Transaction[] = [];
  private warnings: ParseWarning[] = [];
  private totals = new Map<'in' | 'out', number>();
  private processed = 0;
  private warningOverflow = false;
  private opayLayout: Column[] | null = null;
  private descriptionPrefix: { text: string; page: number; row: number } | null = null;
  private descriptionTail: Transaction | null = null;
  private expectedCounts = new Map<'debit' | 'credit', number>();
  private currentSummary: OpaySummary | null = null;
  private sectionReconciliationFailed = false;
  private summaryChecks: SummaryCheck[] = [];

  warn(page: number | null, row: number | null, code: string, message: string) {
    if (['page_failed', 'no_text', 'complex_page', 'unsupported_layout'].includes(code)) {
      this.descriptionPrefix = null;
      this.descriptionTail = null;
    }
    if (this.warnings.length < 500) this.warnings.push({ page, row, code, message });
    else this.warningOverflow = true;
  }

  private acceptRow(cells: Partial<Record<Field, string>>, page: number, row: number): Transaction | null {
    try {
      const date = parseDate(cells.date ?? '');
      const description = (cells.description ?? '').replace(/\s+/g, ' ').trim();
      if (!description) throw new StatementError('missing_description', 'A row has no recognized description.');
      if (cells.status && !/^(?:success(?:ful)?|completed|settled)$/i.test(cells.status)) throw new StatementError('unverified_status', 'A row has a transaction status that requires review.');
      const amount_minor = rowAmount(cells);
      const transaction: Transaction = { date, description, amount_minor, category: categorize(description, amount_minor), type: amount_minor < 0 ? 'debit' : 'credit', source_page: page, source_row: row };
      if (this.opayLayout && this.currentSummary) transaction.account_section = this.currentSummary.section;
      this.transactions.push(transaction);
      return transaction;
    } catch (error) {
      this.warn(page, row, error instanceof StatementError ? error.code : 'malformed_row', error instanceof StatementError ? error.message : 'A transaction row could not be interpreted.');
      return null;
    }
  }

  /** OPay prints summary labels above their values, separate from the table. */
  private readOpaySummary(lines: Line[], page: number) {
    const sectionHeading = lines.flatMap(line => line.spans).map(span => normal(span.text)).find(value => value === 'wallet account' || value === 'savings account');
    const section = sectionHeading === 'savings account' ? 'savings' : sectionHeading === 'wallet account' ? 'wallet' : this.currentSummary?.section ?? 'wallet';
    const summary: OpaySummary = { totals: new Map(), counts: new Map(), start: this.transactions.length, section, page };
    for (const [index, line] of lines.entries()) {
      for (const label of line.spans) {
        const field = normal(label.text);
        if (!['total debit', 'total credit', 'debit count', 'credit count'].includes(field)) continue;
        const below = lines[index + 1];
        if (!below || line.y - below.y > Math.max(18, label.height * 3.2)) {
          this.warn(page, index + 1, 'invalid_total', 'A printed summary value could not be located.');
          continue;
        }
        const right = line.spans.find(span => span.x > label.x + label.width + 3)?.x ?? Infinity;
        const value = below.spans.filter(span => span.x >= label.x - 1 && span.x < right - 1).map(span => span.text).join(' ').trim();
        try {
          const amount = parseAmount(value, true);
          if (amount < 0) throw new Error();
          if (field.endsWith('count')) {
            if (amount % 100 !== 0) throw new Error();
            summary.counts.set(field.startsWith('debit') ? 'debit' : 'credit', amount / 100);
          } else {
            const side = field === 'total debit' ? 'out' : 'in';
            if (summary.totals.has(side) && summary.totals.get(side) !== amount) throw new Error();
            summary.totals.set(side, amount);
          }
        } catch { this.warn(page, index + 1, 'invalid_total', 'A printed summary value is ambiguous.'); }
      }
    }
    if (!summary.totals.size && !summary.counts.size) return;
    if (this.currentSummary) {
      const same = summary.section === this.currentSummary.section && summary.totals.size === this.currentSummary.totals.size && summary.counts.size === this.currentSummary.counts.size && [...summary.totals].every(([key, value]) => this.currentSummary!.totals.get(key) === value) && [...summary.counts].every(([key, value]) => this.currentSummary!.counts.get(key) === value);
      // Section identity comes from its heading, independently of reconciliation.
      if (same) return;
      this.checkSection(this.currentSummary);
    }
    this.currentSummary = summary;
    for (const [key, amount] of summary.totals) {
      const combined = (this.totals.get(key) ?? 0) + amount;
      if (!Number.isSafeInteger(combined)) throw new StatementError('amount_range', 'Printed totals exceed the safe range.');
      this.totals.set(key, combined);
    }
    for (const [key, count] of summary.counts) this.expectedCounts.set(key, (this.expectedCounts.get(key) ?? 0) + count);
  }

  private checkSection(summary: OpaySummary) {
    const insights = generateInsights(this.transactions.slice(summary.start));
    const check: SummaryCheck = {
      section: summary.section, page: summary.page,
      money_out: { printed_minor: summary.totals.get('out') ?? null, extracted_minor: insights.total_spent_minor },
      money_in: { printed_minor: summary.totals.get('in') ?? null, extracted_minor: insights.total_received_minor },
      debit_count: { printed: summary.counts.get('debit') ?? null, extracted: insights.debit_count },
      credit_count: { printed: summary.counts.get('credit') ?? null, extracted: insights.transaction_count - insights.debit_count },
    };
    this.summaryChecks.push(check);
    const moneyDifferences: string[] = [], countDifferences: string[] = [];
    for (const [side, expected] of summary.totals) if (expected !== (side === 'in' ? insights.total_received_minor : insights.total_spent_minor)) moneyDifferences.push(side === 'in' ? 'Total Credit' : 'Total Debit');
    for (const [type, expected] of summary.counts) if (expected !== (type === 'debit' ? insights.debit_count : insights.transaction_count - insights.debit_count)) countDifferences.push(type === 'debit' ? 'Debit Count' : 'Credit Count');
    if (moneyDifferences.length || countDifferences.length) {
      this.sectionReconciliationFailed = true;
      if (moneyDifferences.length) this.warn(summary.page, null, 'section_totals_mismatch', `The ${summary.section} section’s extracted rows do not match its printed ${moneyDifferences.join(' and ')}.`);
      if (countDifferences.length) this.warn(summary.page, null, 'section_count_mismatch', `The ${summary.section} section’s extracted transaction counts do not match its printed ${countDifferences.join(' and ')}.`);
    }
  }

  /** This verified export centers dates/amounts vertically in wrapped rows. */
  private readOpayTable(lines: Line[], columns: Column[], page: number, headerIndex: number | null) {
    const table = lines.map((line, index) => ({ line, row: index + 1, cells: cellsFor(line, columns) }))
      .filter(item => headerIndex === null || item.row > headerIndex + 1);
    const rows = table.filter(item => dateCandidate(item.cells.date));
    if (!rows.length) { this.warn(page, null, 'unsupported_layout', 'No transaction dates were found in the expected OPay columns.'); return; }
    const blocks: DescriptionBlock[] = [];
    for (const item of table) {
      if (!item.cells.description || header(item.line)) continue;
      const height = Math.max(...item.line.spans.filter(span => columns.find(column => span.x >= column.left && span.x < column.right)?.field === 'description').map(span => span.height), 1);
      const previous = blocks.at(-1);
      if (previous && previous.bottom - item.line.y <= Math.max(height, previous.height) * 2.3) {
        previous.parts.push(item.cells.description); previous.bottom = item.line.y;
      } else blocks.push({ parts: [item.cells.description], top: item.line.y, bottom: item.line.y, height, row: item.row });
    }

    const used = new Set<DescriptionBlock>();
    const bindings = new Map<number, DescriptionBlock>();
    const first = blocks[0];
    if (this.descriptionTail) {
      if (first && first.bottom - rows[0].line.y > first.height * 1.3) {
        this.descriptionTail.description += ` ${first.parts.join(' ')}`;
        this.descriptionTail.category = categorize(this.descriptionTail.description, this.descriptionTail.amount_minor);
        used.add(first);
      } else this.warn(page, null, 'missing_continuation', 'A description split across pages could not be completed.');
      this.descriptionTail = null;
    }
    for (const block of blocks) {
      if (used.has(block)) continue;
      const middle = (block.top + block.bottom) / 2;
      let nearest = 0;
      for (let index = 1; index < rows.length; index++) if (Math.abs(rows[index].line.y - middle) < Math.abs(rows[nearest].line.y - middle)) nearest = index;
      let distance = Math.abs(rows[nearest].line.y - middle);
      const partialLastRow = block === blocks.at(-1) && block.bottom >= rows.at(-1)!.line.y && (rows.length === 1 || block.top < rows[rows.length - 2].line.y - block.height * 1.3);
      if (partialLastRow && distance > Math.max(3, block.height * 1.3)) { nearest = rows.length - 1; distance = Math.abs(rows[nearest].line.y - middle); }
      if (distance <= Math.max(3, block.height * 1.3) || partialLastRow) {
        if (bindings.has(nearest)) this.warn(page, block.row, 'ambiguous_description', 'A transaction has multiple unaligned description blocks.');
        else { bindings.set(nearest, block); used.add(block); }
      }
    }
    for (const [index, item] of rows.entries()) {
      const block = bindings.get(index);
      let description = block?.parts.join(' ') ?? '';
      if (index === 0 && this.descriptionPrefix) {
        description = `${this.descriptionPrefix.text} ${description}`.trim();
        this.descriptionPrefix = null;
      }
      const transaction = this.acceptRow({ ...item.cells, description }, page, item.row);
      if (transaction && block && index === rows.length - 1 && block.bottom - item.line.y > 2.5) this.descriptionTail = transaction;
    }
    for (const block of blocks) {
      if (used.has(block)) continue;
      if (block === blocks.at(-1) && rows.at(-1)!.line.y - block.top > block.height * 1.3) {
        this.descriptionPrefix = { text: block.parts.join(' '), page, row: block.row };
      } else this.warn(page, block.row, 'orphan_description', 'A description could not be matched to a transaction.');
    }
    for (const item of table) {
      if (!dateCandidate(item.cells.date) && (item.cells.debit || item.cells.credit) && !header(item.line)) this.warn(page, item.row, 'orphan_amount', 'A debit or credit row has no recognized transaction date.');
    }
  }

  addPage(spans: TextSpan[], page: number) {
    this.processed++;
    if (spans.length > 50_000) { this.warn(page, null, 'complex_page', 'This page exceeds the text complexity limit.'); return; }
    const lines = groupLines(spans);
    if (!lines.length) { this.warn(page, null, 'no_text', 'This page has no selectable text; local OCR may be needed.'); return; }
    // The first page contains account details; later pages can begin with rows.
    if (page === 1) this.accountHolderName = accountNameFromHeader(lines);
    const headers = lines.map((line, index) => ({ columns: header(line), index })).filter(item => item.columns !== null);
    const opayHeader = headers.find(item => opayColumns(item.columns!));
    if (opayHeader) {
      const summaryStart = lines.findIndex((line, index) => index < opayHeader.index && line.spans.some(span => ['accountstatement', 'accountsummary', 'summarydetails', 'walletaccount', 'savingsaccount'].includes(normal(span.text).replace(/ /g, ''))));
      const summaryLines = summaryStart >= 0 ? lines.slice(summaryStart, opayHeader.index) : lines.slice(0, opayHeader.index);
      // A new summary can begin mid-page, after the preceding section's final rows.
      if (this.opayLayout && summaryStart > 0 && lines.slice(0, summaryStart).some(line => dateCandidate(cellsFor(line, this.opayLayout!).date))) this.readOpayTable(lines.slice(0, summaryStart), this.opayLayout, page, null);
      this.opayLayout = opayHeader.columns;
      this.readOpaySummary(summaryLines, page);
      this.readOpayTable(lines, this.opayLayout!, page, opayHeader.index);
      return;
    }
    if (this.opayLayout && !headers.length) { this.readOpayTable(lines, this.opayLayout, page, null); return; }
    if (this.opayLayout) {
      this.warn(page, null, 'layout_changed', 'The transaction layout changed within the statement.');
      this.opayLayout = null;
    }
    let columns: Column[] | null = null;
    let recognized = false;
    let pending: { cells: Partial<Record<Field, string>>; row: number; y: number } | null = null;
    const flush = () => {
      if (!pending) return;
      const { cells, row } = pending;
      pending = null;
      this.acceptRow(cells, page, row);
    };
    for (const [index, line] of lines.entries()) {
      const content = text(line);
      // Only trust an explicit same-line total label and one complete amount.
      const total = /^total money (in|out)\s*:?\s+(.+)$/i.exec(content);
      if (total) {
        flush();
        try {
          const value = parseAmount(total[2], true);
          const side = total[1].toLowerCase() as 'in' | 'out';
          if (value < 0 || (this.totals.has(side) && this.totals.get(side) !== value)) throw new Error();
          this.totals.set(side, value);
        } catch { this.warn(page, index + 1, 'invalid_total', 'A printed statement total is ambiguous.'); }
        continue;
      }
      const recognizedHeader = header(line);
      if (recognizedHeader) { flush(); columns = recognizedHeader; recognized = true; continue; }
      if (!columns) {
        if (dateCandidate(content)) this.warn(page, index + 1, 'unanchored_row', 'A possible transaction before a recognized header was excluded.');
        continue;
      }
      if (/^(?:page\s+\d+(?:\s+(?:of|\/)\s*\d+)?|opening balance\b.*|closing balance\b.*|generated (?:on|at)\b.*)$/i.test(content)) { flush(); continue; }
      const cells = cellsFor(line, columns);
      if (dateCandidate(cells.date)) { flush(); pending = { cells, row: index + 1, y: line.y }; continue; }
      const descriptionOnly = !!cells.description && Object.entries(cells).every(([field, value]) => field === 'description' || !value);
      const dateTimeContinuation = cells.date && /^\d{2}:\d{2}(?::\d{2})?$/.test(cells.date);
      const permissibleFields = Object.keys(cells).every(field => field === 'description' || (field === 'date' && dateTimeContinuation));
      if (pending && pending.y - line.y <= 18 && (descriptionOnly || dateTimeContinuation) && permissibleFields) {
        if (cells.description) pending.cells.description = `${pending.cells.description ?? ''} ${cells.description}`.trim();
        if (dateTimeContinuation) pending.cells.date += ` ${cells.date}`;
        pending.y = line.y;
        continue;
      }
      flush();
      if (Object.values(cells).some(Boolean)) this.warn(page, index + 1, 'unrecognized_row', 'A row below the table header was excluded; check this page.');
    }
    flush();
    if (!recognized) this.warn(page, null, 'unsupported_layout', 'No supported table header was found on this page.');
  }

  finish(): WrapResult {
    if (!this.transactions.length) throw new StatementError('no_transactions', 'No supported transactions were found. We could not read the transaction table in this PDF. Scanned statements need a selectable text layer.');
    if (this.descriptionPrefix) this.warn(this.descriptionPrefix.page, this.descriptionPrefix.row, 'incomplete_row', 'A description at the end of the statement has no transaction date or amount.');
    if (this.descriptionTail) this.warn(this.descriptionTail.source_page, this.descriptionTail.source_row, 'missing_continuation', 'The last transaction description appears to be incomplete.');
    const insights = generateInsights(this.transactions);
    if (this.currentSummary) this.checkSection(this.currentSummary);
    for (const [type, expected] of this.expectedCounts) {
      const actual = type === 'debit' ? insights.debit_count : insights.transaction_count - insights.debit_count;
      if (actual !== expected) this.warn(null, null, 'count_mismatch', 'The extracted transaction count differs from the printed statement count.');
    }
    let reconciliation: WrapResult['quality']['reconciliation'] = 'not_available';
    if (this.totals.has('in') && this.totals.has('out')) {
      reconciliation = !this.sectionReconciliationFailed && this.totals.get('in') === insights.total_received_minor && this.totals.get('out') === insights.total_spent_minor ? 'passed' : 'failed';
      if (reconciliation === 'failed') this.warn(null, null, 'totals_mismatch', 'The listed transactions do not reconcile with the printed statement summary.');
    } else this.warn(null, null, 'totals_unverified', 'Printed totals could not be checked automatically. Compare money in and out with your original PDF.');
    if (this.warningOverflow) this.warnings.push({ page: null, row: null, code: 'warnings_truncated', message: 'Additional parsing issues were omitted from this list. The recap may be incomplete.' });
    return { schema_version: '1.0', account_holder_name: this.accountHolderName, transactions: this.transactions, insights, quality: { status: this.warnings.length ? 'needs_review' : 'ok', pages_processed: this.processed, warnings: this.warnings, reconciliation, summary_checks: this.summaryChecks } };
  }
}
