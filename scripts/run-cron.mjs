// S7 · Real timers. Render's cron jobs run this to "tap" the app's timers:
//   node scripts/run-cron.mjs digest booking-reminders reviews
// Each job is one POST to {APP_URL}/api/cron/{job} with "authorization: Bearer {CRON_SECRET}".
// The app itself decides what is due (3pm summary, 6pm reminders, 10am review texts…), so running
// a job early or twice never sends anything twice. Plain Node (no build, no packages) so the cron
// job starts fast. Never prints the secret.

/**
 * @param {{ appUrl: string, secret: string, jobs: string[], fetch?: (url: string, init: RequestInit) => Promise<Response>, log?: (line: string) => void, retryDelayMs?: number }} o
 * @returns {Promise<boolean>} true when every job answered OK
 */
export async function runCronJobs({ appUrl, secret, jobs, fetch = globalThis.fetch, log = console.log, retryDelayMs = 30_000 }) {
  if (!appUrl) throw new Error('APP_URL is not set – the cron job needs the app address.');
  if (!secret) throw new Error('CRON_SECRET is not set – the cron job needs the same secret as the app.');
  if (!jobs.length) throw new Error('No job given, e.g. node scripts/run-cron.mjs digest');
  const base = appUrl.replace(/\/+$/, '');
  let allOk = true;
  for (const job of jobs) {
    let result = await callOnce(fetch, `${base}/api/cron/${job}`, secret);
    if (!result.ok) {
      // Most likely the app is mid-deploy or waking up: wait and try once more.
      log(`${job}: failed (${result.detail}), trying again`);
      if (retryDelayMs) await new Promise((r) => setTimeout(r, retryDelayMs));
      result = await callOnce(fetch, `${base}/api/cron/${job}`, secret);
    }
    log(result.ok ? `${job}: ${result.detail}` : `${job}: FAILED (${result.detail})`);
    if (!result.ok) allOk = false;
  }
  return allOk;
}

async function callOnce(fetch, url, secret) {
  try {
    const res = await fetch(url, { method: 'POST', headers: { authorization: `Bearer ${secret}` }, signal: AbortSignal.timeout(120_000) });
    const text = (await res.text()).slice(0, 200);
    return { ok: res.ok, detail: res.ok ? text : `HTTP ${res.status}` };
  } catch (err) {
    return { ok: false, detail: err instanceof Error ? err.message : String(err) };
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  runCronJobs({ appUrl: process.env.APP_URL ?? '', secret: process.env.CRON_SECRET ?? '', jobs: process.argv.slice(2) }).then(
    (ok) => process.exit(ok ? 0 : 1),
    (err) => {
      console.error(err.message);
      process.exit(1);
    },
  );
}
