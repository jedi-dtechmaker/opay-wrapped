import type { ReactNode } from 'react';
export function InsightCard({ eyebrow, title, detail, children, tone = 'lime' }: {
  eyebrow: string; title: string; detail: string; children?: ReactNode; tone?: 'lime' | 'emerald' | 'peach';
}) {
  return <section className={`insight-card tone-${tone}`}>
    <p className="eyebrow">{eyebrow}</p><h2>{title}</h2><p className="card-detail">{detail}</p>{children}
  </section>;
}
