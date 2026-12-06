import { useCallback, useEffect, useRef, useState } from 'react';
import { isStoryAudioSupported, StoryAudio } from '../lib/audio';

export function useStoryAudio({ active }: { active: boolean }) {
  const controller = useRef<StoryAudio | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [available, setAvailable] = useState(isStoryAudioSupported);

  useEffect(() => {
    if (!active) {
      setEnabled(false);
      return;
    }
    const audio = new StoryAudio({ onChange: setEnabled, onUnavailable: () => setAvailable(false) });
    controller.current = audio;
    audio.setHidden(document.hidden);
    const visibility = () => audio.setHidden(document.hidden);
    document.addEventListener('visibilitychange', visibility);
    return () => {
      document.removeEventListener('visibilitychange', visibility);
      controller.current = null;
      audio.dispose();
    };
  }, [active]);

  const toggle = useCallback(async () => { await controller.current?.toggle(); }, []);
  const reveal = useCallback((index: number) => controller.current?.reveal(index), []);
  const preview = useCallback(() => controller.current?.preview(), []);
  return { enabled: active && enabled, available, toggle, reveal, preview };
}
