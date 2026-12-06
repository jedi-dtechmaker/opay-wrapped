import { useState, type RefObject } from 'react';
import { demoReport } from '../lib/demo';
import { StoryPoster, PosterDecoration } from './StoryPoster';
import { MAX_FILE_MIB, type ProcessingProgress } from '../lib/types';

type Props = {
  busy: boolean; progress: number; processing: ProcessingProgress | null; error: string;
  inputRef: RefObject<HTMLInputElement | null>;
  onFile: (file: File) => void; onDemo: () => void; onError: (message: string) => void; onCancel: () => void;
};
export function Landing({ busy, progress, processing, error, inputRef, onFile, onDemo, onError, onCancel }: Props) {
  const [dragging, setDragging] = useState(false);
  return <div className="landing">
    <section className="landing-masthead">
      <PosterDecoration />
      <div className="masthead-content">
        <p className="hero-kicker"><span /> THE RECAP YOUR BANK STATEMENT DESERVES</p>
        <h1>YOUR MONEY. <br /><span>WRAPPED.</span></h1>
        <p className="hero-description">The transfers. The data. The “just one more thing.”<br className="desktop-break" /> Your everyday money moves, turned into a story worth replaying.</p>
        <div className="hero-actions"><a href="#statement" className="button primary">Create my Wrapped <span aria-hidden="true">↗</span></a><button className="button hero-demo" onClick={onDemo}>Take a look with demo data <span aria-hidden="true">▷</span></button></div>
        <p className="hero-privacy">NO SIGN-UP. NO UPLOADS. JUST YOUR STORY.</p>
      </div>
      <div className="masthead-bottom"><span>A LITTLE SELF-REFLECTION. A LOT OF PERSONALITY.</span><span>SCROLL TO UNWRAP <span aria-hidden="true">↓</span></span></div>
    </section>

    <section className="recap-preview" aria-label="A preview of the recap designs">
      <div className="section-caption"><span>NOT ANOTHER SPREADSHEET.</span><p>A whole new way to see your money.</p><span>FICTIONAL DEMO PREVIEW ↘</span></div>
      <div className="sample-strip" aria-hidden="true">{[2, 3, 4, 5, 6].map(index => <div className="sample-poster" key={index}><div className="poster-viewport"><StoryPoster report={demoReport} index={index} demo /></div></div>)}</div>
    </section>

    <section id="statement" className="statement-section" aria-labelledby="statement-title">
      <div className="statement-intro"><p className="eyebrow">YOUR NEXT MONEY ERA STARTS HERE</p><h2 id="statement-title">One PDF. <br />Quite a story.</h2><p>Your OPay statement already has the details. Let’s give it a little personality.</p><ol className="how-it-works"><li><span>01</span><div><strong>Bring your statement.</strong><p>A selectable-text PDF from OPay.</p></div></li><li><span>02</span><div><strong>Check the money moves.</strong><p>Review your totals and transactions.</p></div></li><li><span>03</span><div><strong>Unwrap. Save. Show off.</strong><p>Eight chapters. Save the ones you love.</p></div></li></ol></div>
      <div className={`upload-ticket ${dragging ? 'is-dragging' : ''}`} onDragOver={event => { event.preventDefault(); if (!busy) setDragging(true); }} onDragLeave={event => { if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setDragging(false); }} onDrop={event => {
        event.preventDefault(); setDragging(false); if (busy) return;
        const files = event.dataTransfer.files;
        if (files.length !== 1) { onError('Choose one PDF statement at a time.'); return; }
        onFile(files[0]);
      }}>
        <div className="ticket-header"><span>YOUR INVITATION TO UNWRAP</span><span className="ticket-pdf">PDF</span></div>
        <div className="ticket-body"><svg className="statement-file-icon" viewBox="0 0 70 80" fill="none" aria-hidden="true"><path d="M15 5h27l15 15v53H15z" stroke="currentColor" strokeWidth="2" /><path d="M42 5v17h15M25 38h22M25 47h22M25 56h13" stroke="currentColor" strokeWidth="2" /><circle cx="52" cy="61" r="14" fill="#caff55" stroke="currentColor" strokeWidth="2" /><path d="m46 61 4 4 8-9" stroke="currentColor" strokeWidth="2" /></svg>
          <h3>{busy ? 'Finding your storyline…' : dragging ? 'This is the spot.' : 'Drop your OPay statement here.'}</h3><p>{busy ? 'Your recap is being made on this device.' : 'Or choose a file. We’ll take it from here.'}</p>
          <aside className="creator-note" aria-label="A note from the creator"><strong>A NOTE FROM THE CREATOR</strong><p>I originally built this for my personal use, and you’re welcome to try it. I have no access to your OPay account, PDF, or transactions. There’s no backend. Choosing a PDF processes it locally in your browser; it isn’t uploaded.</p></aside>
          <label className={`button primary choose-file ${busy ? 'disabled' : ''}`}>{busy ? 'Reading your PDF…' : 'Choose your OPay PDF'}<span aria-hidden="true">↗</span><input ref={inputRef} type="file" accept=".pdf,application/pdf" aria-label="Choose your OPay PDF" disabled={busy} onChange={event => { const file = event.target.files?.[0]; if (file) onFile(file); }} /></label>
          <span className="file-spec">PDF ONLY · UP TO {MAX_FILE_MIB} MiB · LONG STATEMENTS WELCOME</span>
          {busy && <div className="processing-status"><div role="status"><progress max={100} value={progress} aria-label="Statement processing" /><span>{processing?.phase === 'summarizing' ? 'Building your recap…' : processing?.total_pages ? `${processing.pages_processed.toLocaleString()} of ${processing.total_pages.toLocaleString()} pages read` : 'Opening your statement…'}</span><span>{progress}% · YOUR PDF STAYS RIGHT HERE</span></div><button className="text-button" onClick={onCancel}>Cancel & clear</button></div>}
          {error && <p className="error-message" role="alert">{error}</p>}
        </div>
        <div className="ticket-footer"><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m12 3 8 3v5c0 5-5 9-8 10-3-1-8-5-8-10V6z" stroke="currentColor" strokeWidth="1.5" /><path d="m8 12 3 3 5-6" stroke="currentColor" strokeWidth="1.5" /></svg><p><strong>Your statement stays with you.</strong> Your PDF is read locally in your browser. No account connection, server upload, or backend.</p></div>
      </div>
    </section>
    <section className="privacy-strip"><strong>PERSONAL MONEY. <br />ACTUALLY PERSONAL.</strong><p>No account to create. No statement stored. <br />Only save the recap you choose to share.</p><span className="privacy-orbit" aria-hidden="true">↗</span></section>
  </div>;
}
