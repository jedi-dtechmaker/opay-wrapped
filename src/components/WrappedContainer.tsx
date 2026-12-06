import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { STORY_COUNT, STORY_NAMES } from '../lib/story';
import { topRecipient } from '../lib/recipients';
import type { WrapResult } from '../lib/types';
import { StoryPoster } from './StoryPoster';

export function WrappedContainer({ report, demo = false, onDownloadStory, onStoryOptionsChange, onStoryReveal, soundControls, downloadDisabled = false, downloadBusy = false }: {
  report: WrapResult;
  demo?: boolean;
  onDownloadStory?: (index: number, options: { showRecipientName: boolean }) => void;
  onStoryOptionsChange?: () => void;
  onStoryReveal?: (index: number) => void;
  soundControls?: ReactNode;
  downloadDisabled?: boolean;
  downloadBusy?: boolean;
}) {
  const [index, setIndex] = useState(0);
  const [showRecipientName, setShowRecipientName] = useState(false);
  const reducedMotion = useReducedMotion();
  const touch = useRef<{ x: number; y: number } | null>(null);
  useEffect(() => { onStoryReveal?.(index); }, [index, onStoryReveal]);
  const go = (next: number) => { setIndex(Math.max(0, Math.min(STORY_COUNT - 1, next))); onStoryOptionsChange?.(); };
  return <div className="wrapped">
    {soundControls}
    <div className="story-progress" aria-label={`Story ${index + 1} of ${STORY_COUNT}`}>{STORY_NAMES.map((name, n) => <button key={name} aria-label={`Go to story ${n + 1}: ${name}`} aria-current={n === index ? 'step' : undefined} className={n <= index ? 'active' : ''} onClick={() => go(n)} />)}</div>
    <div className="story-stage" role="region" tabIndex={0} aria-label="Your wrapped stories; focus here to use arrow keys" aria-roledescription="carousel" onKeyDown={event => {
      if (event.target !== event.currentTarget) return;
      if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') { event.preventDefault(); go(index + (event.key === 'ArrowRight' ? 1 : -1)); }
    }} onTouchStart={event => { touch.current = { x: event.touches[0].clientX, y: event.touches[0].clientY }; }} onTouchEnd={event => {
      if (!touch.current) return;
      const dx = event.changedTouches[0].clientX - touch.current.x;
      const dy = event.changedTouches[0].clientY - touch.current.y;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) go(index + (dx < 0 ? 1 : -1));
      touch.current = null;
    }}>
      <AnimatePresence mode="wait" initial={false}><motion.div className="poster-viewport" key={index} initial={reducedMotion ? false : { opacity: 0, y: 14, scale: 0.985 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={reducedMotion ? { opacity: 1 } : { opacity: 0, y: -10 }} transition={{ duration: reducedMotion ? 0 : 0.22 }}><StoryPoster report={report} index={index} demo={demo} showRecipientName={showRecipientName} /></motion.div></AnimatePresence>
    </div>
    <nav className="story-navigation" aria-label="Story navigation"><button className="button quiet" disabled={index === 0} onClick={() => go(index - 1)}>← Previous</button><span aria-live="polite">{String(index + 1).padStart(2, '0')} <span className="navigation-slash">/</span> {String(STORY_COUNT).padStart(2, '0')}</span>{index < STORY_COUNT - 1 ? <button className="button dark" onClick={() => go(index + 1)}>Next story →</button> : <button className="button dark" onClick={() => go(0)}>Replay recap ↺</button>}</nav>
    <p className="story-keyboard-hint">{STORY_NAMES[index]} <span>Swipe, tap, or use ← →</span></p>
    <div className="story-export-controls">
      <label className="story-select-label">Choose a story<select className="story-select" value={index} onChange={event => go(Number(event.target.value))}>{STORY_NAMES.map((name, n) => <option value={n} key={name}>{String(n + 1).padStart(2, '0')} · {name}</option>)}</select></label>
      {index === 5 && topRecipient(report.transactions) && <label className="story-recipient-privacy"><input type="checkbox" checked={showRecipientName} onChange={event => { setShowRecipientName(event.target.checked); onStoryOptionsChange?.(); }} />Show recipient name in this story image</label>}
      {onDownloadStory && <button className="button dark" type="button" disabled={downloadDisabled || downloadBusy} onClick={() => onDownloadStory(index, { showRecipientName })}>{downloadBusy ? 'Preparing story image…' : 'Preview this story image ↗'}</button>}
      {onDownloadStory && downloadDisabled && !downloadBusy && <p className="story-export-note">Complete the review to export this story.</p>}
    </div>
  </div>;
}
