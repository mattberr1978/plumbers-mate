import { randomBytes } from 'node:crypto';
import { getDb, withTenant, type Db } from './client';
import { engineers, enquiries, type Engineer } from './schema';
import { DEFAULT_SETTINGS } from '@/domain/types';
import { urgencyOf } from '@/domain/jobs';
import { getProviders } from '@/providers';
import { putFakeRecording } from '@/providers/fake/transcriber';
import { readWithRules } from '@/providers/reader/rules';

export const GARY = {
  slug: 'gary-gas',
  businessName: 'Gary Gas',
  gasSafeNumber: '000000',
  businessNumber: '+447700900100',
  mobileNumber: '+447700900200',
  basePostcode: 'SE12 8AA',
};

/** Load the demo engineers and sample enquiries into an empty database. Returns false if already seeded. */
export async function seedDemo(db: Db): Promise<boolean> {
  const existing = await db.select().from(engineers);
  if (existing.length) return false;
  await db.insert(engineers).values([
    {
      ...GARY,
      settings: DEFAULT_SETTINGS,
      branding: {
        ownerFirstName: 'Gary',
        about: 'Gary is a Gas Safe registered engineer based in Lee. Day to day he services boilers across South-East London, so he has seen most makes and most faults. He works for himself, so the person you speak to is the person who turns up.',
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
  const [gary] = await db.select().from(engineers).orderBy(engineers.createdAt).limit(1);
  await seedSampleEnquiries(db, gary);
  return true;
}

export async function seed() {
  const seeded = await seedDemo(await getDb());
  console.log(seeded ? 'Seeded Gary Gas (with 6 sample enquiries) and Demo Heating.' : 'Already seeded — run `npm run demo:reset` to start fresh.');
}

const hoursAgo = (h: number) => new Date(Date.now() - h * 60 * 60 * 1000);

/** Fictional sample enquiries (Ofcom drama-range numbers) so the inbox isn't empty in a demo. */
async function seedSampleEnquiries(db: Db, gary: Engineer) {
  const files = getProviders(db).files;
  const samples: (Partial<typeof enquiries.$inferInsert> & { say?: string })[] = [
    { source: 'call', jobType: 'no_heat', customerPhone: '+447700900501', phoneKind: 'mobile', postcode: 'SE9 4AB', outcode: 'SE9', areaName: 'Eltham', travelMinutes: 15, say: "Hi, it's Mrs Patel, SE9 4AB. No heating or hot water since this morning.", createdAt: hoursAgo(2) },
    { source: 'web_form', jobType: 'install', customerName: 'J. Okafor', customerPhone: '+447700900502', phoneKind: 'mobile', postcode: 'SE12 9QR', outcode: 'SE12', areaName: 'Lee', travelMinutes: 5, transcript: 'Old back boiler, looking to switch to a combi.', installAnswers: { propertyType: 'house', bedrooms: 3, bathrooms: 1, boilerType: 'regular', boilerLocation: 'Living room fireplace', timescale: '1_3_months' }, createdAt: hoursAgo(3) },
    { source: 'missed_call', customerPhone: '+447700900503', phoneKind: 'mobile', createdAt: hoursAgo(4) },
    { source: 'sms', jobType: 'service_cert', customerPhone: '+447700900504', phoneKind: 'mobile', postcode: 'SE13 6LH', outcode: 'SE13', areaName: 'Lewisham', travelMinutes: 12, transcript: 'Hi, I need a landlord gas safety certificate for my flat in SE13 6LH, due next month.', createdAt: hoursAgo(5) },
    { source: 'call', jobType: 'plumbing', customerPhone: '+442083180505', phoneKind: 'landline', postcode: 'SE6 2AA', outcode: 'SE6', areaName: 'Catford', travelMinutes: 15, say: 'Hello, dripping tap and a leaking radiator valve, SE6 2AA. Please ring the house phone.', createdAt: hoursAgo(26) },
    { source: 'web_form', jobType: 'other', customerName: 'Sam', customerPhone: '+447700900506', phoneKind: 'mobile', postcode: 'SW11 1AA', outcode: 'SW11', areaName: 'Battersea', travelMinutes: 55, transcript: 'Can you fit a new outside tap?', createdAt: hoursAgo(28) },
  ];
  for (const { say, ...e } of samples) {
    const sid = `REseed_${randomBytes(6).toString('hex')}`;
    const recordingKey = say ? (await putFakeRecording(files, sid, say)).replace('fake://', '') : null;
    const r = readWithRules(say ?? e.transcript ?? '');
    await withTenant(db, gary.id, (tx) =>
      tx.insert(enquiries).values({
        engineerId: gary.id,
        customerName: r.customerName,
        address: r.address,
        summary: r.summary,
        boilerMake: r.boilerMake,
        flags: r.flags,
        urgency: urgencyOf(e.jobType ?? null),
        installToken: randomBytes(16).toString('base64url'),
        transcript: say ?? null,
        recordingKey,
        updatedAt: e.createdAt,
        ...e,
      } as typeof enquiries.$inferInsert),
    );
  }
}

if (process.argv[1]?.endsWith('seed.ts')) {
  seed().then(() => process.exit(0));
}
