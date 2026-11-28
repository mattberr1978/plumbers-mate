import { getDb } from './db/client';
import { seedDemo } from './db/seed';

/** On a fresh demo server (e.g. Render), load the sample data inside the app process instead of a separate script. */
if (process.env.SEED_ON_START === '1') {
  const seeded = await seedDemo(await getDb());
  console.log(seeded ? 'Demo data seeded.' : 'Demo data already present.');
}
