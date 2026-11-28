import { getDb } from './client';
import { engineers } from './schema';
import { DEFAULT_SETTINGS } from '@/domain/types';

export const GARY = {
  slug: 'gary-gas',
  businessName: 'Gary Gas',
  gasSafeNumber: '000000',
  businessNumber: '+447700900100',
  mobileNumber: '+447700900200',
  basePostcode: 'SE12 8AA',
};

export async function seed() {
  const db = await getDb();
  const existing = await db.select().from(engineers);
  if (existing.length) {
    console.log('Already seeded — run `npm run demo:reset` to start fresh.');
    return;
  }
  await db.insert(engineers).values([
    {
      ...GARY,
      settings: DEFAULT_SETTINGS,
      branding: {
        ownerFirstName: 'Gary',
        areas: ['Lee', 'Lewisham', 'Hither Green', 'Blackheath', 'Eltham', 'Grove Park', 'Catford', 'Bromley'],
        reviews: [
          { author: 'Placeholder', text: '[Add a real review from one of Gary’s customers here]' },
          { author: 'Placeholder', text: '[Add a second real review – ask past customers for permission first]' },
        ],
      },
    },
    {
      slug: 'demo-heating',
      businessName: 'Demo Heating',
      gasSafeNumber: '111111',
      businessNumber: '+447700900300',
      mobileNumber: '+447700900301',
      basePostcode: 'SE12 9AA',
      settings: DEFAULT_SETTINGS,
      branding: { ownerFirstName: 'Dana', areas: ['Lee'], reviews: [] },
    },
  ]);
  console.log('Seeded Gary Gas and Demo Heating.');
}

if (process.argv[1]?.endsWith('seed.ts')) {
  seed().then(() => process.exit(0));
}
