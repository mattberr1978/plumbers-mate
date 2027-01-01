/**
 * Feature flags. Every new feature is built behind a flag so unfinished or untested work can be
 * merged safely: it shows in the demo but stays off for real engineers until Matt switches it on.
 *
 * Who wins, strongest first:
 *   1. FEATURES_OFF (env, comma list) – kill switch for everyone.
 *   2. FEATURES_ON (env, comma list) – on for everyone.
 *   3. The engineer's own setting (switched in /admin/features).
 *   4. The default: `demo` in demo mode, `live` otherwise.
 *
 * To add a feature: add an entry below (demo: true, live: false), check it with isFeatureOn(eng, 'key')
 * on the server, and test both states. When a feature has been on for everyone for a while, delete the
 * flag and the old code path.
 */
export interface FeatureDef {
  label: string;
  /** One plain sentence for Matt: what changes for Gary or his customers when this is on. */
  description: string;
  demo: boolean;
  live: boolean;
}

export const FEATURES = {
  feedback: {
    label: 'Questions & ideas',
    description: 'A page in the app where the engineer answers our product questions and sends ideas; the planner agent folds them into the backlog each week.',
    demo: true,
    live: false,
  },
  bigJobAlert: {
    label: 'Big job alert',
    description: 'Gary gets a text straight away about new boilers, replacements, conversions, boiler quotes and landlords with several properties, and they sit near the top of his inbox.',
    demo: true,
    live: false,
  },
  bookIt: {
    label: 'Book it',
    description: 'A big Book it button on each enquiry: pick a day and a time, and the customer gets a confirmation text. Booked jobs leave the inbox list.',
    demo: true,
    live: false,
  },
  dayPlan: {
    label: 'Today\u2019s jobs in a sensible order',
    description: 'On the Jobs tab, today\u2019s jobs that only have a morning / afternoon / evening slot are suggested in the order that cuts driving, with the total driving minutes. Exact-time jobs stay where they are.',
    demo: true,
    live: false,
  },
  reviewRequest: {
    label: 'Ask for a Google review',
    description: 'When Gary taps Done on a job, the customer gets one friendly text the next morning at 10am asking for a Google review (only if he has added his review link in Hours).',
    demo: true,
    live: false,
  },
  onMyWay: {
    label: 'On my way',
    description: 'A big On my way button on today’s bookings texts the customer “Gary’s on his way – about 20 minutes.” (travel time from his base postcode). One text per booking per day.',
    demo: true,
    live: false,
  },
  copyToGasApp: {
    label: 'Copy to GasApp',
    description: 'A Copy to GasApp button on each enquiry puts the customer’s name, address, postcode and phone on the phone’s clipboard in GasApp’s order, so Gary can paste it instead of retyping.',
    demo: true,
    live: false,
  },
  repeatCustomer: {
    label: 'Seen before note',
    description: 'When someone who has contacted Gary before gets in touch again, the inbox and the enquiry say “Seen before · 2 jobs · last: service, Mar 2026”, with a link to the last one.',
    demo: true,
    live: false,
  },
  heardAbout: {
    label: 'How did you hear about us?',
    description: 'The website form asks customers how they heard about Gary (optional), the answer shows on the enquiry, and the metrics page counts them for the last 7 days.',
    demo: true,
    live: false,
  },
  paperwork: {
    label: 'Business details and documents',
    description: 'Gary fills in his business details once (name, Gas Safe number, bank details); they go on tidy PDF documents he can text or email to customers through a private link. Also a Customers list with their properties, and a Save as customer button on each enquiry.',
    demo: true,
    live: false,
  },
  invoices: {
    label: 'Invoices',
    description: 'Gary makes an invoice in a few taps from a customer, texts or emails it, marks it paid, and sees what is unpaid and overdue on a Money page. Needs “Business details and documents” on too.',
    demo: true,
    live: false,
  },
  certificates: {
    label: 'Gas certificates',
    description: 'Gary fills in a landlord gas safety record on his phone one appliance at a time, signs on the screen, and sends the PDF to the landlord. Also a gas warning notice (Immediately Dangerous or At Risk) for unsafe appliances, linked from the record. Needs the business details and documents switch to be on too.',
    demo: true,
    live: false,
  },
  certReminders: {
    label: 'Certificate due reminders',
    description: 'A month before a landlord’s gas safety record is due, they get one text; replying YES puts a job in Gary’s inbox. A Due soon list on the Jobs tab shows what is coming up. Needs Gas certificates on too.',
    demo: true,
    live: false,
  },
  boilerPhotos: {
    label: 'Ask for boiler photos',
    description: 'The first text to customers with a boiler job includes a link to send three photos (boiler, data badge, pipework). The photos show labelled on the enquiry, so Gary knows what he is dealing with before he rings back.',
    demo: true,
    live: false,
  },
  addressFinder: {
    label: 'Address finder',
    description: 'Wherever Gary types an address (customers, properties, gas safety records, business details), he can type the postcode, tap Find address and pick the house from a list instead of typing it all on his phone.',
    demo: true,
    live: false,
  },
  calendarFeed: {
    label: 'Phone calendar',
    description: 'A private calendar link in Settings that Gary’s phone calendar subscribes to, so booked jobs show up next to everything else. Needs Book it.',
    demo: true,
    live: false,
  },
  autoRebook: {
    label: 'Next service pencilled in',
    description: 'When Gary sends a gas safety or boiler service record, next year’s visit goes in his Jobs as Pencilled in (51 weeks on, never a weekend or bank holiday, never after a landlord’s due date). The due reminder text asks the customer to reply YES to confirm or CHANGE for a call back. Needs Book it and Gas certificates on too.',
    demo: true,
    live: false,
  },
  shareDocs: {
    label: 'Share invoices and records from the phone',
    description: 'A Share button on each finished invoice, gas record and warning notice opens the phone’s share sheet (email, WhatsApp Business…) with the PDF attached and a ready-made message. On a computer it opens the email app instead. Needs “Business details and documents” on too.',
    demo: true,
    live: false,
  },
  faultCodes: {
    label: 'Fault codes',
    description: 'The first text and the answerphone for a breakdown ask the customer for the code on the boiler and the make. The code shows on the enquiry with a short “likely” meaning and the manufacturer’s link, plus a button to copy make, model and code for Gary’s manuals app. Lockout and low-pressure codes count as no heat in the inbox order.',
    demo: true,
    live: false,
  },
  weeklyReport: {
    label: 'Calls you\u2019d have missed',
    description: 'Every Monday at 8am Gary gets one text with last week\u2019s numbers (calls he couldn\u2019t answer, how many got a text back and became enquiries, new boilers, how fast he called back). The same numbers show as a This week card at the top of the inbox.',
    demo: true,
    live: false,
  },
  surveysIn: {
    label: 'Surveys and works orders in',
    description: 'Gary adds a works order, survey or materials list from a letting agent or housing association (PDF, photos or pasted email text). The app reads it, he checks it and taps Create job: the job gets the order number, the works and a materials checklist, and a parts list he can send to his merchant. Needs \u201cBusiness details and documents\u201d on too.',
    demo: true,
    live: false,
  },
  remoteFix: {
    label: 'Troubleshoot by phone',
    description: 'A Troubleshoot button on breakdown and no-heat enquiries opens a step-by-step guide Gary follows on the phone: safety questions first (gas, CO, leaks, vulnerable people), then simple checks the customer can do (pressure, reset, frozen pipe, timer). One-tap polite texts for each step, and the outcome (fixed by phone, visit needed, unsafe) is kept on the enquiry.',
    demo: true,
    live: false,
  },
  jobGuests: {
    label: 'Other trades on a job',
    description: 'On a job, Gary can add another trade (e.g. a builder for remedial work). They get a text with a private link to that one job – no account – where they see Gary\u2019s note, the photos he chose and the address (never the customer\u2019s number), post updates and photos, and mark their part done. Gary sees it all on the job.',
    demo: true,
    live: false,
  },
  referrals: {
    label: 'Referral rewards',
    description: 'Links like \u201cShared by Gary Gas using Plumbers Mate\u201d on job links lead to a short Try Plumbers Mate form. Anyone who asks to try it is tagged to the engineer they came from, so Matt can reward them. Gary sees \u201cPeople you\u2019ve introduced\u201d in Settings (first names only).',
    demo: true,
    live: false,
  },
  routeDay: {
    label: 'Route day',
    description: 'For days with a long list of addresses (15–40, often from a contractor) with AM (9–1) and PM (1–6) windows. Paste or upload the list, and Plumbers Mate puts it in a sensible order, shows the next stop and the PMs worth a knock on the way, and keeps track of done and no access (with photos). Export the results at the end of the day.',
    demo: true,
    live: false,
  },
  contractWork: {
    label: 'Contract work',
    description: 'For engineers who work lists for a contractor or a council/housing association. Set up each contract once (More → Contract work): its rates per visit and CIS (20%, 30% or gross). A route day list can belong to a contract; every finished stop is priced, no access shows which attempt it is at that address, and the day ends with what it earned. The contract page shows each week: visits, gross, CIS and what should arrive, and flags a payment that comes in short. Tenant names and phone numbers are never kept from a contract list.',
    demo: true,
    live: false,
  },
  jobTasks: {
    label: 'Tasks on a job',
    description: 'On a job, Gary lists the tasks (e.g. “Cap gas”, “Make good flue hole”) and gives each to himself or to one of the trades on the job. Each trade sees and ticks only their own tasks on their private link. Needs “Other trades on a job”.',
    demo: true,
    live: false,
  },
  jobViewers: {
    label: 'Progress links for landlords and others',
    description: 'On a job, Gary can share a read-only progress link with a landlord, letting agent, council, homeowner, solicitor or estate agent. They see how the job is going and the finished certificates – prices only if they are the one paying, tenant details only for landlords, agents and councils. They can’t post anything.',
    demo: true,
    live: false,
  },
  phoneApps: {
    label: 'Use my phone’s own apps',
    description: 'Next to the customer text and call buttons, Gary can choose to send from his own Messages, WhatsApp, email or phone with the words already written; plus Directions on jobs and customers and Save to contacts. Anything sent that way is noted on the enquiry as not tracked.',
    demo: true,
    live: false,
  },
  appLayout: {
    label: 'App laid out around the day',
    description: 'Five tabs at the bottom (Inbox, Jobs, Customers, Paperwork, More). The Inbox is grouped by what to do first (Urgent, Big jobs, To call back, Waiting on them), and each job shows where it’s up to (Booked → On site → Paperwork → Paid) with one big button for the next step. A gas smell shows only Call now and Done until Gary taps “Made safe – carry on”.',
    demo: true,
    live: false,
  },
  serviceRounds: {
    label: 'Days that build themselves',
    description: 'No fixed service days: next year\u2019s service or gas check is pencilled in on a day that already has a visit in the same district (or the same landlord\u2019s day) – up to 7 a day, back to back – never after a gas safety record is due; otherwise on the anniversary. 5 weeks before, the customer is offered that day by text (YES books it, OTHER gets two more days, nearby days first); no reply after a nudge puts them on Jobs → "Not answered". Each day has a map with the drive between stops, Directions per stop, "Tidy the order" and "Fill this day" (customers due near that day\u2019s jobs). More → Your days sets visits a day and start time.',
    demo: true,
    live: false,
  },
  accountantExport: {
    label: 'Send to my accountant',
    description: 'Invoices → Send to my accountant: pick a month or a tax year (6 Apr–5 Apr) and get a spreadsheet (CSV) of the invoices plus a one-page PDF summary (invoiced, paid, unpaid) to download or share by email. Month-by-month totals on the Invoices page, and a box for the accountant’s email in Business details.',
    demo: true,
    live: false,
  },
  todayHome: {
    label: 'Today, first',
    description: 'The app opens on Today: the contract list (next stop, or paste today\u2019s list), private callers waiting, and today\u2019s own bookings on one screen. Tabs become Today, Callers, Diary, Paperwork, More; Customers moves into More and Paperwork.',
    demo: true,
    live: false,
  },
  oneDay: {
    label: 'One day, one list of jobs',
    description: 'A day is one list: his own jobs and the jobs off a contractor\u2019s list together, in the order he\u2019ll get to them, each tagged Private or with the contractor\u2019s name. Contract jobs can start a gas safety record in one tap.',
    demo: true,
    live: false,
  },
  listCheck: {
    label: 'Check the list before it\u2019s planned',
    description: 'Paste the contractor\u2019s message as it came. Gary sees each job it found, fixes anything unsure, then plans the day. Tenant names and phone numbers are left out. Needs Route day.',
    demo: true,
    live: false,
  },
  dayTally: {
    label: 'End-of-day tally',
    description: 'When a contract list is finished Gary gets one page: jobs done, no access, what it should pay, ready to copy into the contractor\u2019s portal, then the private callers to ring back. Needs Route day.',
    demo: true,
    live: false,
  },
  landlordVisits: {
    label: 'Several properties, one visit',
    description: 'When booking a landlord, Gary can tick more of their properties (up to 10 in all, e.g. four flats on one street) so they go on the same visit: the diary says \u201c4 properties\u201d, the time is 45 min a property for gas checks, and the landlord gets one text listing every address.',
    demo: true,
    live: false,
  },
} satisfies Record<string, FeatureDef>;

export type FeatureKey = keyof typeof FEATURES;

export interface FeatureContext {
  demo: boolean;
  overrides: Record<string, boolean>;
  envOn: string[];
  envOff: string[];
}

export function featureOn<R extends Record<string, FeatureDef>>(key: keyof R & string, ctx: FeatureContext, registry: R): boolean {
  const def = Object.prototype.hasOwnProperty.call(registry, key) ? registry[key] : undefined;
  if (!def) return false;
  if (ctx.envOff.includes(key)) return false;
  if (ctx.envOn.includes(key)) return true;
  if (typeof ctx.overrides[key] === 'boolean') return ctx.overrides[key];
  return ctx.demo ? def.demo : def.live;
}

export function parseFeatureList(raw: string | undefined): string[] {
  return (raw ?? '').split(',').map((s) => s.trim()).filter(Boolean);
}
