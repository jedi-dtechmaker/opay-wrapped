export const CATEGORY_LABELS = {
  transfers: 'Transfers & savings', airtime_data: 'Airtime & data', bills: 'Bills',
  food: 'Food', shopping: 'Shopping', transport: 'Transport', fees: 'Fees',
  other: 'Other', income: 'Money in',
} as const;
export type Category = keyof typeof CATEGORY_LABELS;
export type AccountSection = 'wallet' | 'savings';
export type RecapScope = AccountSection | 'statement';
export type Transaction = {
  date: string;
  description: string;
  /** Signed integer kobo. Negative = debit, positive = credit. */
  amount_minor: number;
  category: Category;
  type: 'debit' | 'credit';
  source_page: number;
  source_row: number;
  account_section?: AccountSection;
};
export type ParseWarning = { page: number | null; row: number | null; code: string; message: string };
export type SummaryCheck = {
  section: 'wallet' | 'savings';
  page: number;
  money_out: { printed_minor: number | null; extracted_minor: number };
  money_in: { printed_minor: number | null; extracted_minor: number };
  debit_count: { printed: number | null; extracted: number };
  credit_count: { printed: number | null; extracted: number };
};
export type Insights = {
  period_start: string | null;
  period_end: string | null;
  total_spent_minor: number;
  total_received_minor: number;
  net_flow_minor: number;
  transaction_count: number;
  debit_count: number;
  top_category: { category: Category; amount_minor: number } | null;
  busiest_month: { month: string; count: number } | null;
  biggest_expense: { date: string; amount_minor: number; category: Category } | null;
  monthly_spend: { month: string; amount_minor: number }[];
  category_spend: { category: Category; amount_minor: number }[];
};
export type WrapResult = {
  schema_version: '1.0';
  account_holder_name?: string;
  transactions: Transaction[];
  insights: Insights;
  /** Presentation selects one account; transaction-derived insights remain exact. */
  recap_scope?: RecapScope;
  quality: {
    status: 'ok' | 'needs_review';
    pages_processed: number;
    warnings: ParseWarning[];
    reconciliation: 'not_available' | 'passed' | 'failed';
    /** Per-section evidence. Missing evidence never permits a summary mismatch override. */
    summary_checks?: SummaryCheck[];
  };
};
export class StatementError extends Error {
  constructor(public code: string, message: string) { super(message); this.name = 'StatementError'; }
}
export type ProcessingProgress = {
  phase: 'opening' | 'reading' | 'summarizing';
  pages_processed: number;
  total_pages: number | null;
};
export const MAX_FILE_MIB = 100;
export const MAX_BYTES = MAX_FILE_MIB * 1024 * 1024;
