/** Waits for `p` at most `ms` milliseconds; never throws (a follow-up step that may fail quietly). */
export function withinMs(p: Promise<unknown>, ms: number): Promise<void> {
  return new Promise((resolve) => {
    const t = setTimeout(resolve, ms);
    p.then(() => { clearTimeout(t); resolve(); }, () => { clearTimeout(t); resolve(); });
  });
}
