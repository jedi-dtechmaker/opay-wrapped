import { useEffect, useMemo, useRef, useState } from 'react';
import { Brand } from './components/Brand';
import { Landing } from './components/Landing';
import { WrappedContainer } from './components/WrappedContainer';
import { TransactionReview } from './components/TransactionReview';
import { ReconciliationDetails } from './components/ReconciliationDetails';
import { SoundControls } from './components/SoundControls';
import { useStoryAudio } from './hooks/useStoryAudio';
import { demoReport } from './lib/demo';
import { money } from './lib/format';
import { parseStatement } from './lib/parser';
import { createStoryImage } from './lib/share';
import { getSharePolicy } from './lib/share-policy';
import { availableRecapScopes, getRecapTotals, selectRecapReport } from './lib/recap';
import { recapPeriod } from './lib/story';
import { MAX_BYTES, MAX_FILE_MIB, type ProcessingProgress, type RecapScope, type WrapResult } from './lib/types';

export default function App() {
  const [sourceReport, setSourceReport] = useState<WrapResult | null>(null);
  const [name, setName] = useState('');
  const [page, setPage] = useState<'review' | 'stories'>('review');
  const [scope, setScope] = useState<RecapScope>('wallet');
  const report = useMemo(() => sourceReport ? { ...selectRecapReport(sourceReport, scope), account_holder_name: name.trim().replace(/\s+/g, ' ').slice(0, 80) || undefined } : null, [sourceReport, scope, name]);
  const sound = useStoryAudio({ active: Boolean(report) });
  const totals = report ? getRecapTotals(report) : null;
  const scopes = sourceReport ? availableRecapScopes(sourceReport) : [];
  const [demo, setDemo] = useState(false), [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [reviewed, setReviewed] = useState(false), [progress, setProgress] = useState(0);
  const [processing, setProcessing] = useState<ProcessingProgress | null>(null);
  const input = useRef<HTMLInputElement>(null), controller = useRef<AbortController | null>(null);
  const requestId = useRef(0);
  useEffect(() => () => { requestId.current++; controller.current?.abort(); }, []);
  function reset() {
    requestId.current++; controller.current?.abort(); controller.current = null;
    setSourceReport(null); setName(''); setPage('review'); setScope('wallet'); setDemo(false); setBusy(false); setError(''); setReviewed(false); setProgress(0);
    setProcessing(null);
    if (input.current) input.current.value = '';
  }
  async function load(file: File) {
    reset();
    const id = requestId.current;
    if (!file.name.toLowerCase().endsWith('.pdf')) { setError('Choose an OPay statement saved as a PDF.'); return; }
    if (!file.size || file.size > MAX_BYTES) { setError(`Choose a non-empty PDF up to ${MAX_FILE_MIB} MiB.`); return; }
    setBusy(true);
    const active = new AbortController(); controller.current = active;
    try {
      const result = await parseStatement(file, (percent, details) => {
        if (id === requestId.current) { setProgress(percent); if (details) setProcessing(details); }
      }, active.signal);
      if (id === requestId.current && !active.signal.aborted) { setSourceReport(result); setName(result.account_holder_name ?? ''); window.scrollTo?.({ top: 0 }); }
    } catch (cause) {
      if (id === requestId.current && !active.signal.aborted) setError(cause instanceof Error ? cause.message : 'The PDF could not be processed.');
    } finally { if (id === requestId.current) { setBusy(false); controller.current = null; } }
  }
  const sharePolicy = report ? getSharePolicy(report) : 'review';
  const blocking = sharePolicy === 'blocked';
  const incomplete = sharePolicy === 'incomplete';
  const summaryDifference = sharePolicy === 'acknowledge_summary_difference';
  const visibleWarnings = report?.quality.warnings.filter(warning => !summaryDifference || !['totals_mismatch', 'section_totals_mismatch'].includes(warning.code)) ?? [];
  function loadDemo() { reset(); setDemo(true); setSourceReport(demoReport); setName(demoReport.account_holder_name ?? ''); window.scrollTo?.({ top: 0 }); }
  function previewStory(index: number, options: { showRecipientName: boolean } = { showRecipientName: false }) {
    if (!report || blocking || (!reviewed && !incomplete)) return;
    try {
      const image = createStoryImage(report, index, demo, { acknowledgeSummaryDifference: summaryDifference && reviewed, showRecipientName: options.showRecipientName });
      const link = document.createElement('a'); link.href = image; link.download = `opay-wrapped-story-${index + 1}.png`; link.click();
      setError('');
      sound.preview();
    } catch { setError('Your browser could not create the story image.'); }
  }
  return <div className={`app-shell ${report ? 'is-recap' : 'is-landing'}`}>
    <header className="site-header"><div className="header-inner"><a className="brand-home" href={import.meta.env.BASE_URL} aria-label="OPay Wrapped home"><Brand /></a><span className="header-edition">THE PERSONAL MONEY RECAP</span><div className="header-actions"><div className="header-identity"><span className="local-badge"><i /> PRIVATE BY DESIGN</span><span className="maker-credit">Built by <a href="https://www.linkedin.com/in/blessingik" target="_blank" rel="noopener noreferrer">jedi_dtechmaker</a></span></div>{(report || busy) && <button className="text-button" onClick={reset}>{busy ? 'Cancel import' : 'Clear statement'}</button>}</div></div></header>
    <main>{!report ? <Landing busy={busy} progress={progress} processing={processing} error={error} inputRef={input} onFile={file => { void load(file); }} onDemo={loadDemo} onError={setError} onCancel={reset} /> : <div className="results">
      <div className="results-heading"><div><p className="eyebrow">THE STATEMENT. THE DIRECTOR’S CUT.</p><h1>Your money story</h1><p className="period">Activity observed: {recapPeriod(report)}</p></div><span className="report-tag">{demo ? 'SYNTHETIC DEMO DATA' : 'YOUR LOCAL STATEMENT'}</span></div>
      {demo && <p className="demo-banner"><span className="demo-dot" /> You’re in the demo. Fictional transactions, a very real preview of your recap.</p>}
      {blocking && <p className="error-message" role="alert">Choose an account with transactions to create stories.</p>}
      {page === 'review' && scopes.length > 1 && <label className="recap-scope-switch">Account for this recap<select value={report.recap_scope} onChange={event => { setScope(event.target.value as RecapScope); setReviewed(false); setError(''); }}>{scopes.map(value => <option key={value} value={value}>{value === 'wallet' ? 'Wallet account' : value === 'savings' ? 'Savings account' : 'Statement'}</option>)}</select><span>Each account has its own totals and stories.</span></label>}
      {summaryDifference && <p className="summary-notice" role="status">Headline totals use the PDF’s printed {totals!.label.toLowerCase()} summary. Detailed stories use its listed transactions, which differ from that summary. Review the source note before sharing.</p>}
      {page === 'review' ? <><div className="review-page"><aside className="review-panel"><div className="review-ticket-heading"><span>THE FINAL CHECK</span><span aria-hidden="true">↗</span></div><div className="review-panel-body"><p className="eyebrow">BEFORE YOUR RECAP GOES ANYWHERE</p><h2>{blocking ? 'A little review needed.' : summaryDifference ? 'Review your recap source.' : 'One last look.'}</h2><p className="quality-status" data-state={demo ? 'demo' : report.quality.reconciliation}>{demo ? 'Demo · no PDF was processed' : `${report.quality.pages_processed} pages read · Printed totals: ${report.quality.reconciliation === 'failed' ? 'differ' : report.quality.reconciliation.replace('_', ' ')}`}</p><dl className="review-totals"><div><dt>Money out</dt><dd>{money(totals!.money_out_minor)}</dd></div><div><dt>Money in</dt><dd>{money(totals!.money_in_minor)}</dd></div><div><dt>Transactions</dt><dd>{report.insights.transaction_count.toLocaleString('en-NG')}</dd></div></dl><p className="recap-source">{totals!.basis === 'printed' ? `Money in and out are the PDF’s printed ${totals!.label.toLowerCase()} totals.` : 'Money in and out are calculated from listed transactions; printed account totals were unavailable.'} Categories, recipient rankings, and transaction details come from the selected account’s listed rows.</p>
        {!!report.quality.summary_checks?.some(check => check.money_out.printed_minor !== check.money_out.extracted_minor || check.money_in.printed_minor !== check.money_in.extracted_minor) && <details className="quality-details"><summary>Compare with extracted rows</summary><ReconciliationDetails checks={report.quality.summary_checks ?? []} countsMatch={summaryDifference} transactionCount={report.insights.transaction_count} usesPrintedTotals={totals!.basis === 'printed'} /></details>}
        {!incomplete && !!visibleWarnings.length && <ul className="warning-list" aria-label="Parsing warnings">{visibleWarnings.map((warning, index) => <li key={index}>{warning.message}{warning.page != null && ` (page ${warning.page}${warning.row != null ? `, line ${warning.row}` : ''})`}</li>)}</ul>}
        <p id="summary-difference-note">{summaryDifference ? 'Check the printed totals and listed rows against your PDF. The image states which totals and transaction details it uses.' : 'Check the totals and extracted rows against your PDF. Your recap covers the activity dates above, even if that’s only part of a year.'}</p>
        <label className="holder-name">Name on your stories<input value={name} maxLength={80} onChange={event => { setName(event.target.value); }} placeholder="Enter your name" autoComplete="name" /><span>Check the name before sharing; it will appear on every story and downloaded image.</span></label>
        {!incomplete && <label className="review-checkbox"><input type="checkbox" checked={reviewed} disabled={blocking} aria-describedby={summaryDifference ? 'summary-difference-note' : undefined} onChange={event => { setReviewed(event.target.checked); }} /><span>{demo ? 'I understand these are fictional demo figures.' : summaryDifference ? 'I understand headline totals use the printed summary and detailed insights use the listed transactions.' : 'I checked the totals and transactions against my statement.'}</span></label>}
        <button className="button primary share-button" disabled={blocking || (!reviewed && !incomplete)} onClick={() => { setPage('stories'); window.scrollTo?.({ top: 0 }); }}>See my stories ↗</button><p className="fine-print">Swipe through your stories and download each one. Recipient names stay masked unless you choose to reveal them. Account numbers and references are excluded.</p>{error && <p className="error-message" role="alert">{error}</p>}
      </div></aside></div><TransactionReview transactions={report.transactions} /></> : <><div className="stories-page"><button className="text-button stories-back" onClick={() => { setPage('review'); window.scrollTo?.({ top: 0 }); }}>← Back to review</button><WrappedContainer key={report.recap_scope} report={report} demo={demo} onDownloadStory={previewStory} downloadDisabled={blocking || (!reviewed && !incomplete)} onStoryReveal={sound.reveal} soundControls={<SoundControls enabled={sound.enabled} available={sound.available} onToggle={sound.toggle} />} />{incomplete && <div className="story-quality-note"><p>Some transactions may not have been detected, so your recap may be incomplete.</p>{!!visibleWarnings.length && <details><summary>See details</summary><ul className="warning-list" aria-label="Parsing warnings">{visibleWarnings.map((warning, index) => <li key={index}>{warning.message}{warning.page != null && ` (page ${warning.page}${warning.row != null ? `, line ${warning.row}` : ''})`}</li>)}</ul></details>}</div>}</div>
      {error && <p className="error-message" role="alert">{error}</p>}
      </>}
    </div>}</main>
    <footer className="site-footer"><div><Brand compact /><span>YOUR MONEY. YOUR STORY. YOUR BUSINESS.</span></div><p className="footer-privacy">Built for personal use. You’re welcome to try it.<br />Your PDF stays in your browser. I have no access to your OPay account, statement, or transactions. No backend.<br /><span>Unofficial community project. Not affiliated with OPay.</span></p>{report ? <button className="footer-action" onClick={reset}>Start a new chapter ↗</button> : <a href="#statement">Let’s unwrap it ↗</a>}</footer>
  </div>;
}
