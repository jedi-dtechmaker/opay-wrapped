export function Brand({ compact = false }: { compact?: boolean }) {
  return <span className={`brand ${compact ? 'brand--compact' : ''}`}>
    <svg className="brand-symbol" viewBox="0 0 40 40" fill="none" aria-hidden="true"><path d="M31 9a15 15 0 1 0 0 22" stroke="currentColor" strokeWidth="5.5" strokeLinecap="round" /><circle cx="32" cy="9" r="2.75" fill="currentColor" /></svg>
    <span className="brand-name">opay<span className="brand-wrapped">wrapped</span></span>
  </span>;
}
