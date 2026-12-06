type AudioContextConstructor = new () => AudioContext;

function audioConstructor(): AudioContextConstructor | undefined {
  if (typeof window === 'undefined') return undefined;
  return window.AudioContext ?? (window as Window & { webkitAudioContext?: AudioContextConstructor }).webkitAudioContext;
}

export function isStoryAudioSupported(): boolean {
  return Boolean(audioConstructor());
}

interface StoryAudioOptions {
  onChange?: (enabled: boolean) => void;
  onUnavailable?: () => void;
  createContext?: () => AudioContext;
}

// An original pentatonic loop, synthesized on the device. No audio files,
// microphone permission, network requests, or statement data are involved.
const melody = [0, -1, 2, 4, -1, 3, 2, -1, 1, -1, 3, 4, -1, 2, -1, -1,
  0, 2, -1, 4, -1, 3, -1, 2, 1, -1, 2, 3, -1, 1, -1, -1];
const notes = [261.63, 293.66, 329.63, 392, 440];
const stepSeconds = 60 / 104 / 2;

export class StoryAudio {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private voices = new Set<OscillatorNode>();
  private timer: ReturnType<typeof setInterval> | undefined;
  private desired = false;
  private enabled = false;
  private hidden = false;
  private disposed = false;
  private failed = false;
  private revision = 0;
  private step = 0;
  private nextTime = 0;
  private readonly createContext: (() => AudioContext) | undefined;

  constructor(private readonly options: StoryAudioOptions = {}) {
    const Constructor = audioConstructor();
    this.createContext = options.createContext ?? (Constructor ? () => new Constructor() : undefined);
  }

  async toggle(): Promise<void> {
    if (this.disposed || this.failed || !this.createContext) return;
    this.desired = !this.desired;
    const revision = ++this.revision;
    if (!this.desired) {
      this.change(false);
      this.stop();
      this.suspend();
      return;
    }
    try {
      // Both creation and resume begin in the caller's button gesture.
      if (!this.context) {
        this.context = this.createContext();
        this.master = this.context.createGain();
        this.master.gain.value = 0;
        this.master.connect(this.context.destination);
      }
      await this.resume(revision);
    } catch {
      if (revision === this.revision) this.fail();
    }
  }

  setHidden(hidden: boolean): void {
    if (this.disposed || this.hidden === hidden) return;
    this.hidden = hidden;
    const revision = ++this.revision;
    if (hidden) {
      this.stop();
      this.suspend();
    } else if (this.desired) {
      void this.resume(revision);
    }
  }

  reveal(index: number): void {
    if (!this.canPlay()) return;
    try {
      const at = this.context!.currentTime + 0.01;
      const note = notes[((index % notes.length) + notes.length) % notes.length]!;
      this.tone(note * 2, at, 0.24, 0.12, 'sine');
      this.tone(note * 3, at + 0.07, 0.3, 0.055, 'sine');
    } catch { this.fail(); }
  }

  preview(): void {
    if (!this.canPlay()) return;
    try {
      const at = this.context!.currentTime + 0.01;
      [523.25, 659.25, 783.99].forEach((frequency, index) => {
        this.tone(frequency, at + index * 0.065, 0.36, 0.085, 'sine');
      });
    } catch { this.fail(); }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.desired = false;
    this.revision++;
    this.change(false);
    this.stop();
    const context = this.context;
    this.context = null;
    this.master?.disconnect();
    this.master = null;
    if (context && context.state !== 'closed') void context.close().catch(() => {});
  }

  private change(enabled: boolean): void {
    if (this.enabled === enabled) return;
    this.enabled = enabled;
    this.options.onChange?.(enabled);
  }

  private async resume(revision: number): Promise<void> {
    const context = this.context;
    if (!context || this.hidden || !this.desired || this.disposed) return;
    try {
      await context.resume();
      if (revision !== this.revision || this.disposed || !this.desired || this.hidden) return;
      if (context.state !== 'running') throw new Error('Audio did not start.');
      this.change(true);
      this.master!.gain.setValueAtTime(0, context.currentTime);
      this.master!.gain.linearRampToValueAtTime(0.2, context.currentTime + 0.12);
      this.step = 0;
      this.nextTime = context.currentTime + 0.04;
      this.schedule();
      this.timer = setInterval(() => {
        try { this.schedule(); } catch { this.fail(); }
      }, 70);
    } catch {
      if (revision === this.revision && !this.disposed) this.fail();
    }
  }

  private canPlay(): boolean {
    return this.enabled && this.desired && !this.hidden && !this.disposed && this.context?.state === 'running';
  }

  private schedule(): void {
    if (!this.canPlay()) return;
    const now = this.context!.currentTime;
    // Skip missed beats after a heavily throttled tab instead of catching up.
    if (this.nextTime < now - stepSeconds) this.nextTime = now + 0.025;
    while (this.nextTime < now + 0.18) {
      const note = melody[this.step % melody.length]!;
      if (note >= 0) this.tone(notes[note]!, this.nextTime, 0.4, 0.065, 'triangle');
      if (this.step % 4 === 0) this.tone(65.41, this.nextTime, 0.24, 0.18, 'sine');
      if (this.step % 4 === 2) this.tone(880, this.nextTime, 0.035, 0.025, 'sine');
      this.step++;
      this.nextTime += stepSeconds;
    }
  }

  private tone(frequency: number, at: number, duration: number, volume: number, type: OscillatorType): void {
    const context = this.context!;
    const oscillator = context.createOscillator();
    const envelope = context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, at);
    envelope.gain.setValueAtTime(0, at);
    envelope.gain.linearRampToValueAtTime(volume, at + 0.012);
    envelope.gain.exponentialRampToValueAtTime(0.0001, at + duration);
    oscillator.connect(envelope);
    envelope.connect(this.master!);
    this.voices.add(oscillator);
    oscillator.onended = () => {
      this.voices.delete(oscillator);
      oscillator.disconnect();
      envelope.disconnect();
    };
    oscillator.start(at);
    oscillator.stop(at + duration + 0.02);
  }

  private stop(): void {
    clearInterval(this.timer);
    this.timer = undefined;
    if (this.context && this.master) {
      this.master.gain.cancelScheduledValues(this.context.currentTime);
      this.master.gain.setValueAtTime(0, this.context.currentTime);
    }
    for (const voice of this.voices) {
      try { voice.stop(); } catch { /* Already ended. */ }
      voice.disconnect();
    }
    this.voices.clear();
  }

  private suspend(): void {
    const context = this.context;
    if (context && context.state !== 'closed') {
      void context.suspend().catch(() => { if (!this.disposed) this.fail(); });
    }
  }

  private fail(): void {
    if (this.disposed || this.failed) return;
    this.failed = true;
    this.desired = false;
    this.revision++;
    this.change(false);
    this.stop();
    this.options.onUnavailable?.();
    const context = this.context;
    this.context = null;
    this.master?.disconnect();
    this.master = null;
    if (context && context.state !== 'closed') void context.close().catch(() => {});
  }
}
