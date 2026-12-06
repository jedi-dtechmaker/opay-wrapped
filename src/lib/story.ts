import { categoryLabel, dateLabel } from './format';
import type { Category, WrapResult } from './types';

export const STORY_NAMES = ['Your opening scene', 'The money moves', 'Tap, send, repeat', 'Your spending playlist', 'The plot twist', 'Your top recipient', 'Your money personality', 'That’s a wrap'];
export const STORY_COUNT = STORY_NAMES.length;
export const STORY_COLORS = ['#16c7a2', '#24135f', '#ffb67f', '#ff7293', '#9ddbf4'];

/** Explicit descriptions only: a network name or generic recharge does not identify the product. */
export function connectionSpend(report: WrapResult) {
  return report.transactions.reduce((totals, tx) => {
    if (tx.amount_minor >= 0 || tx.category !== 'airtime_data') return totals;
    const data = /\b(?:data|internet bundle)\b/i.test(tx.description);
    const airtime = /\bairtime\b/i.test(tx.description);
    if (data && !airtime) totals.data += -tx.amount_minor;
    else if (airtime && !data) totals.airtime += -tx.amount_minor;
    else totals.unspecified += -tx.amount_minor;
    return totals;
  }, { data: 0, airtime: 0, unspecified: 0 });
}

export function recapPeriod(report: WrapResult) {
  const { period_start: start, period_end: end } = report.insights;
  return start && end ? `${dateLabel(start)} – ${dateLabel(end)}` : 'Your statement period';
}
export function recapEdition(report: WrapResult) {
  const { period_start: start, period_end: end } = report.insights;
  return start && end && start.slice(0, 4) === end.slice(0, 4) ? `${start.slice(0, 4)} RECAP` : 'YOUR RECAP';
}
export function compactMoney(minor: number) {
  const amount = Math.abs(minor / 100), sign = minor < 0 ? '−' : '';
  const unit = amount >= 1e9 ? [1e9, 'B'] as const : amount >= 1e6 ? [1e6, 'M'] as const : amount >= 1e4 ? [1e3, 'K'] as const : null;
  return unit ? `${sign}₦${new Intl.NumberFormat('en-NG', { maximumFractionDigits: 2 }).format(amount / unit[0])}${unit[1]}` : `${sign}₦${new Intl.NumberFormat('en-NG', { maximumFractionDigits: 2 }).format(amount)}`;
}
export function categoryPlaylist(report: WrapResult) {
  const { category_spend: categories, total_spent_minor: total } = report.insights;
  const items = categories.length > 5 ? [
    ...categories.slice(0, 4).map(item => ({ label: categoryLabel(item.category), amount: item.amount_minor })),
    { label: 'Everything else', amount: categories.slice(4).reduce((sum, item) => sum + item.amount_minor, 0) },
  ] : categories.map(item => ({ label: categoryLabel(item.category), amount: item.amount_minor }));
  return items.map((item, index) => ({ ...item, percent: total ? item.amount / total * 100 : 0, color: STORY_COLORS[index % STORY_COLORS.length] }));
}
type Persona = { title: string; description: string; motto: string };
const personas: Partial<Record<Category, Persona>> = {
  transfers: { title: 'THE HUMAN\nPAYMENT\nGATEWAY.', description: 'Transfers and savings led your money out. This statement had places to be, one money move at a time.', motto: '“If it can be transferred,\nit can be sorted.”' },
  bills: { title: 'THE LIFE\nADMIN\nLEGEND.', description: 'Bills took the top spot in your money out. This chapter was full of keeping everyday life ticking.', motto: '“Paid. Sorted.\nOn to the next thing.”' },
  airtime_data: { title: 'ALWAYS\nCONNECTED.', description: 'Airtime and data led your money out. Staying connected was a recurring theme in this statement.', motto: '“The conversation\ncontinues.”' },
  food: { title: 'THE EVERYDAY\nENTHUSIAST.', description: 'Food was the leading category in your money out. Everyday bites had their own chapter in this recap.', motto: '“Life happens.\nLunch happens too.”' },
  shopping: { title: 'THE EVERYDAY\nENTHUSIAST.', description: 'Shopping led your money out. A few everyday finds made their way into this statement’s storyline.', motto: '“A little something\nfor the plot.”' },
  transport: { title: 'THE ONE\nON THE\nMOVE.', description: 'Transport led your money out. Getting from here to there was a big part of this statement.', motto: '“Next stop,\nnext chapter.”' },
};
export function moneyPersona(report: WrapResult): Persona {
  const { top_category: top, total_spent_minor: total } = report.insights;
  if (top && top.amount_minor / total >= 0.3 && personas[top.category]) return personas[top.category]!;
  return { title: 'THE MONEY\nMOVER.', description: 'A bit of this, a bit of that. Your statement spread its moves across its own mix of everyday moments.', motto: '“Every move\nhas a story.”' };
}
export function activityRhythm(report: WrapResult): number[] {
  const days = Array.from({ length: 31 }, () => 0);
  report.transactions.forEach(tx => { days[Number(tx.date.slice(8, 10)) - 1]++; });
  const max = Math.max(1, ...days);
  return days.map(count => count / max);
}
