interface SoundControlsProps {
  enabled: boolean;
  available: boolean;
  onToggle: () => void | Promise<void>;
}

export function SoundControls({ enabled, available, onToggle }: SoundControlsProps) {
  return <div className="sound-controls">
    <button type="button" className="sound-toggle" aria-label={enabled ? 'Mute sound' : 'Turn sound on'}
      aria-pressed={enabled} disabled={!available} onClick={() => { void onToggle(); }}>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
        <path d="M11 5 6 9H3v6h3l5 4V5Z" strokeLinejoin="round" />
        {enabled ? <><path d="M15 8a6 6 0 0 1 0 8" strokeLinecap="round" /><path d="M18 5a10 10 0 0 1 0 14" strokeLinecap="round" /></>
          : <path d="m16 9 5 6m0-6-5 6" strokeLinecap="round" />}
      </svg>
      <span>{enabled ? 'Sound on' : 'Sound off'}</span>
    </button>
    <span className="sound-caption">{available ? 'A little rhythm for your recap.' : 'Sound is unavailable in this browser.'}</span>
  </div>;
}
