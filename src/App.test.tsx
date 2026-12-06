import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import App from './App';
import { demoReport } from './lib/demo';
import { parseStatement } from './lib/parser';
import { InsightCard } from './components/InsightCard';
import { WrappedContainer } from './components/WrappedContainer';
import { summaryDifferenceReport } from './test-fixtures';
vi.mock('./lib/parser', () => ({ parseStatement: vi.fn() }));

describe('private story experience', () => {
  it('loads a clearly labelled demo without network calls, then clears it', async () => {
    const fetch = vi.fn(); vi.stubGlobal('fetch', fetch);
    const user = userEvent.setup(); render(<App />);
    await user.click(screen.getByRole('button', { name: /take a look with demo/i }));
    expect(screen.getByText('SYNTHETIC DEMO DATA')).toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: /see my stories/i })).toBeDisabled();
    await user.click(screen.getByRole('checkbox'));
    expect(screen.getByRole('button', { name: /see my stories/i })).toBeEnabled();
    await user.click(screen.getByRole('button', { name: /see my stories/i }));
    expect(screen.getByText('THE MONEY STORY OF Tomi Bello')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /download this story/i })).toBeEnabled();
    expect(screen.queryByText('One last look.')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /back to review/i }));
    expect(screen.getByText('One last look.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Clear statement' }));
    expect(screen.getByRole('heading', { name: /your money. wrapped./i })).toBeInTheDocument();
  });
  it('only captures arrow keys on the focused story region', async () => {
    render(<WrappedContainer report={demoReport} />);
    fireEvent.keyDown(document.body, { key: 'ArrowRight' });
    expect(screen.getByRole('heading', { name: /all those little moves/i })).toBeInTheDocument();
    const region = screen.getByRole('region', { name: /your wrapped stories/i }); region.focus();
    fireEvent.keyDown(region, { key: 'ArrowRight' });
    expect(await screen.findByRole('heading', { name: /the money was moving/i })).toBeInTheDocument();
  });
  it('rejects non-PDF input without invoking the parser', async () => {
    vi.mocked(parseStatement).mockClear(); render(<App />);
    fireEvent.change(screen.getByLabelText('Choose your OPay PDF'), { target: { files: [new File(['x'], 'statement.txt')] } });
    expect(await screen.findByRole('alert')).toHaveTextContent(/saved as a PDF/);
    expect(parseStatement).not.toHaveBeenCalled();
  });
  it('cancels pending work and ignores a late result', async () => {
    let complete!: (value: typeof demoReport) => void;
    vi.mocked(parseStatement).mockImplementation((_file, progress) => {
      progress?.(42, { phase: 'reading', pages_processed: 210, total_pages: 500 });
      return new Promise(resolve => { complete = resolve; });
    });
    render(<App />);
    fireEvent.change(screen.getByLabelText('Choose your OPay PDF'), { target: { files: [new File(['%PDF-'], 'statement.pdf')] } });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Cancel & clear' })).toBeInTheDocument());
    expect(screen.getByText('210 of 500 pages read')).toBeInTheDocument();
    const signal = vi.mocked(parseStatement).mock.calls.at(-1)![2];
    fireEvent.click(screen.getByRole('button', { name: 'Cancel & clear' }));
    expect(signal?.aborted).toBe(true);
    complete(demoReport);
    await waitFor(() => expect(screen.queryByText('Your money story')).not.toBeInTheDocument());
  });
  it('allows incomplete stories and shows the notice below the cards', async () => {
    vi.mocked(parseStatement).mockResolvedValue({ ...demoReport, quality: { ...demoReport.quality, status: 'needs_review', warnings: [{ code: 'invalid_date', message: 'A row was excluded.', page: 1, row: 3 }] } });
    render(<App />);
    fireEvent.change(screen.getByLabelText('Choose your OPay PDF'), { target: { files: [new File(['%PDF-'], 'statement.pdf')] } });
    const button = await screen.findByRole('button', { name: /see my stories/i });
    expect(button).toBeEnabled();
    fireEvent.click(button);
    const notice = screen.getByText(/some transactions may not have been detected/i);
    expect(notice).toBeInTheDocument();
    expect(screen.getByRole('article', { name: /recap chapter 1/i })).not.toContainElement(notice);
    expect(screen.getByRole('button', { name: /download this story/i })).toBeEnabled();
  });
  it('shows the summary comparison and requires a fresh acknowledgement for each import', async () => {
    vi.mocked(parseStatement).mockResolvedValue(summaryDifferenceReport());
    render(<App />);
    fireEvent.change(screen.getByLabelText('Choose your OPay PDF'), { target: { files: [new File(['%PDF-'], 'statement.pdf')] } });
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(/Headline totals use the PDF’s printed wallet account summary/i));
    expect(document.querySelector('.review-totals dd')).toHaveTextContent('₦12');
    fireEvent.click(screen.getByText('Compare with extracted rows'));
    const comparison = screen.getByRole('region', { name: 'Printed summary differences' });
    expect(comparison).toHaveTextContent('₦10');
    expect(comparison).toHaveTextContent('₦12');
    expect(comparison).toHaveTextContent('Difference₦2');
    expect(screen.getByRole('checkbox')).toBeEnabled();
    expect(screen.getByRole('button', { name: /see my stories/i })).toBeDisabled();
    fireEvent.click(screen.getByRole('checkbox'));
    expect(screen.getByRole('button', { name: /see my stories/i })).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: 'Clear statement' }));
    fireEvent.change(screen.getByLabelText('Choose your OPay PDF'), { target: { files: [new File(['%PDF-'], 'next.pdf')] } });
    expect(await screen.findByRole('checkbox')).not.toBeChecked();
    expect(screen.getByRole('button', { name: /see my stories/i })).toBeDisabled();
  });
  it('renders the sample insight card consistently', () => {
    const { container } = render(<InsightCard eyebrow="Money out" title="₦12,500" detail="Gross debits, including transfers." />);
    expect(container.innerHTML).toMatchInlineSnapshot(`"<section class=\"insight-card tone-lime\"><p class=\"eyebrow\">Money out</p><h2>₦12,500</h2><p class=\"card-detail\">Gross debits, including transfers.</p></section>"`);
  });
});
