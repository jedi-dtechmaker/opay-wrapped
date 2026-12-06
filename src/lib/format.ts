import { CATEGORY_LABELS, type Category } from './types';
export const money = (minor: number) => new Intl.NumberFormat('en-NG', {
  style: 'currency', currency: 'NGN', minimumFractionDigits: 0, maximumFractionDigits: 2,
}).format(minor / 100);
export const categoryLabel = (category: Category) => CATEGORY_LABELS[category];
export const dateLabel = (value: string) => new Date(`${value}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
export const monthLabel = (value: string) => new Date(`${value}-01T12:00:00`).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' });
