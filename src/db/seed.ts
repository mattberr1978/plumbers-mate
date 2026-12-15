import { randomBytes } from 'node:crypto';
import { getDb, withTenant, type Db } from './client';
import { engineers, enquiries, type Engineer } from './schema';
import { DEFAULT_ROUNDS, DEFAULT_SETTINGS } from '@/domain/types';
import { urgencyOf, jobTypeFromDigit } from '@/domain/jobs';
import type { JobType } from '@/domain/types';
import { normalisePhone, phoneKind } from '@/domain/phone';
import { outcodeOf } from '@/domain/postcode';
import examples from '../../data/demo-enquiries.json';
import { getProviders } from '@/providers';
import { putFakeRecording } from '@/providers/fake/transcriber';
import { readWithRules } from '@/providers/reader/rules';
import { seedRounds } from './seed-rounds';
import { seedRoute } from './seed-route';

const GARY_FIRST_NAME = 'Gary';

export const GARY = {
  slug: 'gary-gas',
  businessName: 'Gary Gas',
  gasSafeNumber: '000000',
  businessNumber: '+447700900100',
  mobileNumber: '+447700900200',
  basePostcode: 'SE12 8AA',
};

/** Load the demo engineer (Gary Gas – one engineer, one inbox) and sample enquiries into an empty database. Returns false if already seeded. */
export async function seedDemo(db: Db): Promise<boolean> {
  const existing = await db.select().from(engineers);
  if (existing.length) return false;
  await db.insert(engineers).values([
    {
      ...GARY,
      // SR1: Gary's demo service days (only used while the serviceRounds feature is on).
      settings: { ...DEFAULT_SETTINGS, rounds: { ...DEFAULT_ROUNDS, areas: [{ outcode: 'SE12', days: [2] }, { outcode: 'SE9', days: [2] }, { outcode: 'SE3', days: [3] }, { outcode: 'SE13', days: [4] }, { outcode: 'SE6', days: [4] }] } },
      branding: {
        ownerFirstName: GARY_FIRST_NAME,
        // A made-up logo for the fictional demo business (public/demo/). Also printed on his records and invoices.
        logoUrl: '/demo/gary-gas-logo.svg',
        markUrl: '/demo/gary-gas-mark.svg',
        about: 'Gary is a Gas Safe registered engineer based in Lee. Day to day he services boilers across South-East London, so he has seen most makes and most faults. He works for himself, so the person you speak to is the person who turns up.',
        areas: ['Lee', 'Lewisham', 'Hither Green', 'Blackheath', 'Eltham', 'Grove Park', 'Catford', 'Bromley'],
        reviews: [
          { author: 'Placeholder', text: '[Add a real review from one of Gary’s customers here]' },
          { author: 'Placeholder', text: '[Add a second real review – ask past customers for permission first]' },
        ],
      },
    },
  ]);
  const [gary] = await db.select().from(engineers).orderBy(engineers.createdAt).limit(1);
  await seedSampleEnquiries(db, gary);
  // SR1–SR5: customers, last year's records and this month's round visits, offers and replies.
  await seedRounds(db, gary);
  // RD: a contractor's list of addresses for today, under way.
  await seedRoute(db, gary);
  return true;
}

export async function seed() {
  const seeded = await seedDemo(await getDb());
  console.log(seeded ? 'Seeded Gary Gas with 31 sample enquiries.' : 'Already seeded — run `npm run demo:reset` to start fresh.');
}

const hoursAgo = (h: number) => new Date(Date.now() - h * 60 * 60 * 1000);

type Example = { id: string; source: 'call' | 'sms' | 'web_form' | 'missed_call'; digit?: string; from?: string; name?: string; phone?: string; postcode?: string; jobType?: JobType; hoursAgo: number; text: string };

/** The job a caller picked, upgraded to a boiler install when they asked for a new boiler or a quote (as applyReading does live). */
function exampleJob(e: Example): JobType | null {
  if (e.source === 'web_form') return e.jobType ?? 'other';
  if (e.source !== 'call') return null;
  const job = jobTypeFromDigit(e.digit ?? '') ?? 'other';
  return job === 'other' && /\b(new|replace(?:ment)?|quote)\b[\w\s]{0,20}\b(boiler|combi)\b/i.test(e.text) ? 'install' : job;
}

/**
 * Fictional Gary Gas enquiries (Ofcom drama-range numbers) so the demo inbox looks like a real week:
 * the 30 hand-written examples in data/demo-enquiries.json, read by the rules reader like a live voicemail.
 * Anything older than 9 hours (bar gas smells) is marked done, so the open list is about a dozen.
 */
async function seedSampleEnquiries(db: Db, gary: Engineer) {
  const p = getProviders(db);
  const all: Example[] = [...(examples as Example[]), { id: 'm01', source: 'missed_call', from: '+447700900503', hoursAgo: 0.5, text: '' }];
  for (const e of all) {
    const createdAt = hoursAgo(e.hoursAgo);
    const phone = e.phone ?? e.from ?? '';
    const isCall = e.source === 'call';
    const recordingKey = isCall ? (await putFakeRecording(p.files, `REseed_${randomBytes(6).toString('hex')}`, e.text)).replace('fake://', '') : null;
    const r = readWithRules(e.text, { engineerFirstName: GARY_FIRST_NAME });
    const jobType = exampleJob(e);
    const pc = e.postcode ?? r.postcode;
    const info = pc ? await p.postcodes.lookup(pc) : null;
    const travelMinutes = info ? await p.travel.minutesFrom(outcodeOf(GARY.basePostcode), info.postcode) : null;
    const status = e.hoursAgo >= 9 && !r.flags.includes('gas_smell') ? 'done' : 'open';
    await withTenant(db, gary.id, (tx) =>
      tx.insert(enquiries).values({
        engineerId: gary.id,
        source: e.source,
        jobType,
        customerName: e.name ?? r.customerName,
        customerPhone: normalisePhone(phone) ?? phone,
        phoneKind: phoneKind(phone),
        address: r.address,
        postcode: info?.postcode ?? null,
        outcode: info?.outcode ?? null,
        areaName: info?.areaName ?? null,
        travelMinutes,
        summary: e.source === 'missed_call' ? null : r.summary,
        boilerMake: r.boilerMake,
        flags: r.flags,
        urgency: urgencyOf(jobType),
        installToken: randomBytes(16).toString('base64url'),
        transcript: e.text || null,
        recordingKey,
        status,
        createdAt,
        updatedAt: createdAt,
      } as typeof enquiries.$inferInsert),
    );
  }
}

if (process.argv[1]?.endsWith('seed.ts')) {
  seed().then(() => process.exit(0));
}
