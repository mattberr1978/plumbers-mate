/**
 * A hard time limit around an AI call. If the call hasn't finished in `ms`, the fallback answers instead,
 * so a stalled connection can never hang a page or a phone webhook.
 */
export async function withHardLimit<T>(call: () => Promise<T>, ms: number, fallback: () => Promise<T>, what: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<'late'>((resolve) => { timer = setTimeout(() => resolve('late'), ms); });
  try {
    const r = await Promise.race([call(), late]);
    if (r === 'late') { console.error(`${what}: no reply in ${ms}ms, using the fallback`); return fallback(); }
    return r;
  } finally {
    clearTimeout(timer);
  }
}
