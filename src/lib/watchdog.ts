/** A slow document can keep progressing; only a stalled stage expires. */
export function startInactivityWatchdog(onStall: () => void, timeoutMs = 120_000) {
  let timer: ReturnType<typeof setTimeout>;
  let cleared = false;
  const reset = () => {
    if (cleared) return;
    clearTimeout(timer);
    timer = setTimeout(onStall, timeoutMs);
  };
  reset();
  return {
    reset,
    clear: () => { cleared = true; clearTimeout(timer); },
  };
}
