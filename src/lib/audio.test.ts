import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SoundControls } from '../components/SoundControls';
import { useStoryAudio } from '../hooks/useStoryAudio';
import { StoryAudio } from './audio';

function fakeContext() {
  const parameter = () => ({ value: 0, setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn(),
    exponentialRampToValueAtTime: vi.fn(), cancelScheduledValues: vi.fn() });
  const voices: { start: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn>; disconnect: ReturnType<typeof vi.fn> }[] = [];
  const context = {
    state: 'suspended', currentTime: 0, destination: {},
    createGain: vi.fn(() => ({ gain: parameter(), connect: vi.fn(), disconnect: vi.fn() })),
    createOscillator: vi.fn(() => {
      const voice = { frequency: parameter(), type: 'sine', connect: vi.fn(), disconnect: vi.fn(),
        start: vi.fn(), stop: vi.fn(), onended: null };
      voices.push(voice);
      return voice;
    }),
    resume: vi.fn(async () => { context.state = 'running'; }),
    suspend: vi.fn(async () => { context.state = 'suspended'; }),
    close: vi.fn(async () => { context.state = 'closed'; }),
  };
  return { context, voices, asContext: context as unknown as AudioContext };
}

afterEach(() => vi.useRealTimers());

describe('optional story sound', () => {
  it('creates no audio until enabled and gates all cues immediately when muted', async () => {
    vi.useFakeTimers();
    const fake = fakeContext();
    const createContext = vi.fn(() => fake.asContext);
    const onChange = vi.fn();
    const audio = new StoryAudio({ createContext, onChange });
    audio.reveal(0); audio.preview();
    expect(createContext).not.toHaveBeenCalled();
    await audio.toggle();
    expect(fake.context.resume).toHaveBeenCalledOnce();
    expect(onChange).toHaveBeenLastCalledWith(true);
    const loopVoices = fake.voices.length;
    audio.reveal(3); audio.preview();
    expect(fake.voices.length).toBeGreaterThan(loopVoices);
    await audio.toggle();
    const mutedVoices = fake.voices.length;
    audio.reveal(4); audio.preview();
    fake.context.currentTime = 20;
    vi.advanceTimersByTime(20_000);
    expect(fake.voices).toHaveLength(mutedVoices);
    expect(onChange).toHaveBeenLastCalledWith(false);
    expect(fake.context.suspend).toHaveBeenCalledOnce();
    expect(fake.voices.every(voice => voice.stop.mock.calls.length >= 2)).toBe(true);
    audio.dispose();
  });

  it('pauses while hidden and resumes only a previously enabled soundtrack', async () => {
    vi.useFakeTimers();
    const fake = fakeContext();
    const onChange = vi.fn();
    const audio = new StoryAudio({ createContext: () => fake.asContext, onChange });
    audio.setHidden(true); audio.setHidden(false);
    expect(fake.context.resume).not.toHaveBeenCalled();
    await audio.toggle();
    audio.setHidden(true);
    const hiddenVoices = fake.voices.length;
    audio.reveal(1); audio.preview();
    fake.context.currentTime = 300;
    vi.advanceTimersByTime(300_000);
    expect(fake.voices).toHaveLength(hiddenVoices);
    expect(fake.context.suspend).toHaveBeenCalledOnce();
    expect(onChange).toHaveBeenLastCalledWith(true);
    audio.setHidden(false);
    await Promise.resolve();
    expect(fake.context.resume).toHaveBeenCalledTimes(2);
    expect(fake.voices.length).toBeGreaterThan(hiddenVoices);
    await audio.toggle();
    audio.setHidden(true); audio.setHidden(false);
    expect(fake.context.resume).toHaveBeenCalledTimes(2);
    audio.dispose();
  });

  it('releases its context on clear and ignores a late resume after disposal', async () => {
    const fake = fakeContext();
    let complete!: () => void;
    fake.context.resume.mockImplementation(() => new Promise<void>(resolve => { complete = () => { fake.context.state = 'running'; resolve(); }; }));
    const onChange = vi.fn();
    const audio = new StoryAudio({ createContext: () => fake.asContext, onChange });
    const pending = audio.toggle();
    audio.dispose();
    expect(fake.context.close).toHaveBeenCalledOnce();
    complete(); await pending;
    expect(onChange).not.toHaveBeenCalledWith(true);
    expect(fake.voices).toHaveLength(0);
    audio.dispose();
    expect(fake.context.close).toHaveBeenCalledOnce();
  });

  it('honours mute even when a previous resume is still pending', async () => {
    const fake = fakeContext();
    let complete!: () => void;
    fake.context.resume.mockImplementation(() => new Promise<void>(resolve => { complete = () => { fake.context.state = 'running'; resolve(); }; }));
    const onChange = vi.fn();
    const audio = new StoryAudio({ createContext: () => fake.asContext, onChange });
    const pending = audio.toggle();
    await audio.toggle();
    complete(); await pending;
    audio.preview();
    expect(onChange).not.toHaveBeenCalledWith(true);
    expect(fake.voices).toHaveLength(0);
    audio.dispose();
  });

  it('turns sound off gracefully if the device refuses playback', async () => {
    const fake = fakeContext();
    fake.context.resume.mockRejectedValue(new Error('Device unavailable'));
    const onUnavailable = vi.fn();
    const onChange = vi.fn();
    const audio = new StoryAudio({ createContext: () => fake.asContext, onChange, onUnavailable });
    await expect(audio.toggle()).resolves.toBeUndefined();
    audio.reveal(0); audio.preview();
    expect(onChange).not.toHaveBeenCalledWith(true);
    expect(onUnavailable).toHaveBeenCalledOnce();
    expect(fake.context.close).toHaveBeenCalledOnce();
    expect(fake.voices).toHaveLength(0);
    audio.dispose();
  });

  it('clears the hook on report removal and starts a new report muted', async () => {
    vi.useFakeTimers();
    const fake = fakeContext();
    const Constructor = vi.fn(function () { return fake.asContext; });
    vi.stubGlobal('AudioContext', Constructor);
    const { result, rerender, unmount } = renderHook(({ active }) => useStoryAudio({ active }), { initialProps: { active: true } });
    expect(result.current.available).toBe(true);
    expect(result.current.enabled).toBe(false);
    expect(Constructor).not.toHaveBeenCalled();
    await act(() => result.current.toggle());
    expect(result.current.enabled).toBe(true);
    rerender({ active: false });
    expect(result.current.enabled).toBe(false);
    expect(fake.context.close).toHaveBeenCalledOnce();
    rerender({ active: true });
    expect(result.current.enabled).toBe(false);
    expect(Constructor).toHaveBeenCalledOnce();
    unmount();
  });

  it('connects document visibility to playback and removes that listener on unmount', async () => {
    vi.useFakeTimers();
    const fake = fakeContext();
    vi.stubGlobal('AudioContext', vi.fn(function () { return fake.asContext; }));
    const visibility = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
    const { result, unmount } = renderHook(() => useStoryAudio({ active: true }));
    await act(() => result.current.toggle());
    visibility.mockReturnValue(true);
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    expect(fake.context.suspend).toHaveBeenCalledOnce();
    visibility.mockReturnValue(false);
    await act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
    expect(fake.context.resume).toHaveBeenCalledTimes(2);
    unmount();
    const resumeCalls = fake.context.resume.mock.calls.length;
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    expect(fake.context.resume).toHaveBeenCalledTimes(resumeCalls);
    visibility.mockRestore();
  });

  it('exposes the sound state and action accessibly', () => {
    const onToggle = vi.fn();
    const { rerender } = render(createElement(SoundControls, { enabled: false, available: true, onToggle }));
    const button = screen.getByRole('button', { name: 'Turn sound on' });
    expect(button).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(button);
    expect(onToggle).toHaveBeenCalledOnce();
    rerender(createElement(SoundControls, { enabled: true, available: true, onToggle }));
    expect(screen.getByRole('button', { name: 'Mute sound' })).toHaveAttribute('aria-pressed', 'true');
    rerender(createElement(SoundControls, { enabled: false, available: false, onToggle }));
    expect(screen.getByRole('button', { name: 'Turn sound on' })).toBeDisabled();
    expect(screen.getByText(/unavailable in this browser/i)).toBeInTheDocument();
  });
});
