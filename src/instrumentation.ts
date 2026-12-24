/** Runs once as the app starts: stop straight away, in plain words, if the live copy's settings aren't all there. */
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs' && (process.env.PROVIDERS ?? 'fake') !== 'fake') {
    const { config } = await import('@/config');
    try {
      config();
    } catch (e) {
      console.error(`\nPlumbers Mate can't start. ${(e as Error).message}.\nAdd them in Render: plumbers-mate-live, Environment. See docs/runbook.md.\n`);
      process.exit(1);
    }
  }
}
