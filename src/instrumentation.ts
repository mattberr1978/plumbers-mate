import type { Instrumentation } from 'next';

/** Next calls this for every server error it catches. We count it, with no personal data (see recordError). */
export const onRequestError: Instrumentation.onRequestError = async (err, _request, context) => {
  // Written this way round so the build leaves the import out of the edge (middleware) bundle.
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { recordError } = await import('./server/ops');
    // routePath is the pattern (/inbox/route/[id]); the real address could hold a customer's details.
    await recordError(err, `${context.routePath} (${context.routeType})`);
  }
};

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
