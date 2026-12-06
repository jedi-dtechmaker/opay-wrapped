import { expect, test } from '@playwright/test';

test('sound starts only after a click, plays reveal/preview cues, and stops on mute or clear', async ({ page }) => {
  await page.addInitScript(() => {
    const stats = { created: 0, oscillators: 0, closed: 0, frequencies: [] as number[] };
    const contexts: AudioContext[] = [];
    const OriginalContext = window.AudioContext;
    class AuditedContext extends OriginalContext {
      constructor() { super(); stats.created++; contexts.push(this); }
      override createOscillator() {
        stats.oscillators++;
        const oscillator = super.createOscillator();
        const original = oscillator.frequency.setValueAtTime.bind(oscillator.frequency);
        oscillator.frequency.setValueAtTime = (value, time) => { stats.frequencies.push(value); return original(value, time); };
        return oscillator;
      }
      override close() { stats.closed++; return super.close(); }
    }
    window.AudioContext = AuditedContext;
    Object.defineProperty(window, '__audioAudit', { value: { stats, state: () => contexts.at(-1)?.state } });
  });
  const stats = () => page.evaluate(() => (window as unknown as { __audioAudit: { stats: { created: number; oscillators: number; closed: number; frequencies: number[] }; state: () => string } }).__audioAudit.stats);
  const state = () => page.evaluate(() => (window as unknown as { __audioAudit: { state: () => string } }).__audioAudit.state());
  await page.goto('/');
  await page.getByRole('button', { name: /take a look with demo/i }).click();
  expect((await stats()).created).toBe(0);
  await page.locator('.review-checkbox input').check();
  await page.getByRole('button', { name: 'See my stories ↗' }).click();
  await page.getByRole('button', { name: 'Turn sound on' }).click();
  await expect(page.getByRole('button', { name: 'Mute sound' })).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(state).toBe('running');
  await page.getByRole('button', { name: 'Next story →' }).click();
  await expect.poll(async () => (await stats()).frequencies.includes(587.32)).toBe(true);
  await page.getByRole('button', { name: 'Download this story ↓' }).click();
  await expect.poll(async () => (await stats()).frequencies.includes(783.99)).toBe(true);
  await page.getByRole('button', { name: 'Mute sound' }).click();
  await expect.poll(state).toBe('suspended');
  const mutedOscillators = (await stats()).oscillators;
  await page.getByRole('button', { name: 'Next story →' }).click();
  await expect(page.getByRole('heading', { name: 'Tap. Send. Repeat.' })).toBeVisible();
  expect((await stats()).oscillators).toBe(mutedOscillators);
  await page.getByRole('button', { name: 'Turn sound on' }).click();
  await expect.poll(state).toBe('running');
  expect((await stats()).created).toBe(1);
  await page.getByRole('button', { name: 'Clear statement' }).click();
  await expect.poll(state).toBe('closed');
  expect((await stats()).closed).toBe(1);
  await page.getByRole('button', { name: /take a look with demo/i }).click();
  await page.locator('.review-checkbox input').check();
  await page.getByRole('button', { name: 'See my stories ↗' }).click();
  await expect(page.getByRole('button', { name: 'Turn sound on' })).toHaveAttribute('aria-pressed', 'false');
  expect((await stats()).created).toBe(1);
});
