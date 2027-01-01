import { pgTable, uuid, text, jsonb, timestamp, integer, boolean, primaryKey, unique, doublePrecision, type AnyPgColumn } from 'drizzle-orm/pg-core';
import type { HeardAbout } from '@/domain/heard-about';
import type { ContactWay } from '@/domain/new-job';
import type { BookingSlot } from '@/domain/booking';
import type { VisitProperty } from '@/domain/visit';
import type { Flag } from '@/providers/types';
import type { BusinessDetails } from '@/domain/business';
import type { CustomerKind } from '@/domain/customer';
import type { JobMaterial, ReadSurvey, SurveyPriority } from '@/domain/survey';
import type { DocumentStatus } from '@/domain/documents';
import type { TroubleshootLog } from '@/domain/troubleshoot';
import type { Branding, EngineerSettings, BookingStatus, EnquirySource, EnquiryStatus, JobType, Outcome, PhoneKind } from '@/domain/types';

export const engineers = pgTable('engineers', {
  id: uuid('id').primaryKey().defaultRandom(),
  slug: text('slug').notNull().unique(),
  businessName: text('business_name').notNull(),
  gasSafeNumber: text('gas_safe_number').notNull(),
  businessNumber: text('business_number').notNull().unique(),
  mobileNumber: text('mobile_number').notNull(),
  basePostcode: text('base_postcode').notNull(),
  domain: text('domain').unique(),
  settings: jsonb('settings').$type<EngineerSettings>().notNull(),
  branding: jsonb('branding').$type<Branding>().notNull(),
  lastSeenAt: timestamp('last_seen_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const enquiries = pgTable('enquiries', {
  id: uuid('id').primaryKey().defaultRandom(),
  engineerId: uuid('engineer_id').notNull().references(() => engineers.id),
  source: text('source').$type<EnquirySource>().notNull(),
  jobType: text('job_type').$type<JobType>(),
  urgency: integer('urgency').notNull(),
  customerName: text('customer_name'),
  customerPhone: text('customer_phone'),
  phoneKind: text('phone_kind').$type<PhoneKind>().notNull(),
  postcode: text('postcode'),
  outcode: text('outcode'),
  areaName: text('area_name'),
  travelMinutes: integer('travel_minutes'),
  transcript: text('transcript'),
  address: text('address'),
  summary: text('summary'),
  boilerMake: text('boiler_make'),
  heardAbout: text('heard_about').$type<HeardAbout>(),
  /** J2: how they got in touch, for jobs Gary added himself (source 'manual'). */
  contactVia: text('contact_via').$type<ContactWay>(),
  /** J2: the saved customer a job added by hand is for. */
  customerId: uuid('customer_id').references((): AnyPgColumn => customers.id),
  flags: text('flags').array().$type<Flag[]>().notNull().default([]),
  /** L3: from a works order – the client's order number and priority, the date they want it done by (YYYY-MM-DD), the works and the materials checklist. */
  orderRef: text('order_ref'),
  orderPriority: text('order_priority').$type<SurveyPriority>(),
  targetDate: text('target_date'),
  works: jsonb('works').$type<string[]>().notNull().default([]),
  materials: jsonb('materials').$type<JobMaterial[]>().notNull().default([]),
  recordingKey: text('recording_key'),
  installToken: text('install_token').notNull().unique(),
  installAnswers: jsonb('install_answers'),
  /** Z1: the remote troubleshooting guide's answers and outcome (empty until Gary starts it). */
  troubleshoot: jsonb('troubleshoot').$type<TroubleshootLog>(),
  photoKeys: text('photo_keys').array().notNull().default([]),
  status: text('status').$type<EnquiryStatus>().notNull().default('open'),
  outcome: text('outcome').$type<Outcome>(),
  snoozedUntil: timestamp('snoozed_until', { withTimezone: true }),
  callbackAt: timestamp('callback_at', { withTimezone: true }),
  ackSentAt: timestamp('ack_sent_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export type MessageKind = 'ack' | 'missed_call' | 'postcode_request' | 'install_link' | 'decline' | 'digest' | 'urgent_alert' | 'login_code' | 'customer_reply' | 'gas_alert' | 'big_job_alert' | 'review_request' | 'booking_confirm' | 'booking_cancel' | 'document' | 'invoice_reminder' | 'cert_reminder' | 'booking_reminder' | 'on_my_way' | 'weekly_report' | 'troubleshoot' | 'guest_invite' | 'viewer_invite' | 'fault_found' | 'sent_via_phone';

export const messages = pgTable('messages', {
  id: uuid('id').primaryKey().defaultRandom(),
  engineerId: uuid('engineer_id').notNull().references(() => engineers.id),
  enquiryId: uuid('enquiry_id').references(() => enquiries.id),
  direction: text('direction').$type<'in' | 'out'>().notNull(),
  kind: text('kind').$type<MessageKind>().notNull(),
  toNumber: text('to_number').notNull(),
  fromNumber: text('from_number').notNull(),
  body: text('body').notNull(),
  providerSid: text('provider_sid').unique(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const bookings = pgTable('bookings', {
  id: uuid('id').primaryKey().defaultRandom(),
  engineerId: uuid('engineer_id').notNull().references(() => engineers.id),
  /** The enquiry it was booked from. Empty for visits pencilled in from a record (B4). */
  enquiryId: uuid('enquiry_id').references(() => enquiries.id),
  /** B4: the gas safety / service record this next visit was pencilled in from. */
  documentId: uuid('document_id').references(() => documents.id),
  /** London calendar day, YYYY-MM-DD. */
  bookedDate: text('booked_date').notNull(),
  slot: text('slot').$type<BookingSlot>().notNull(),
  exactTime: text('exact_time'),
  /** C3: when the day-before reminder text went out (empty = not yet). */
  reminderSentAt: timestamp('reminder_sent_at', { withTimezone: true }),
  startAt: timestamp('start_at', { withTimezone: true }).notNull(),
  endAt: timestamp('end_at', { withTimezone: true }).notNull(),
  status: text('status').$type<BookingStatus>().notNull().default('booked'),
  /** C4: when the On my way text went out for this booking's day (once per booking per day). */
  onMyWayAt: timestamp('on_my_way_at', { withTimezone: true }),
  /** C7: the landlord's other properties on the same visit (the job's own address is the first). */
  extraProperties: jsonb('extra_properties').$type<VisitProperty[]>().notNull().default([]),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const reviewRequests = pgTable('review_requests', {
  engineerId: uuid('engineer_id').notNull().references(() => engineers.id),
  phone: text('phone').notNull(),
  enquiryId: uuid('enquiry_id').references(() => enquiries.id),
  dueAt: timestamp('due_at', { withTimezone: true }).notNull(),
  status: text('status').$type<'pending' | 'sent' | 'skipped'>().notNull().default('pending'),
  sentAt: timestamp('sent_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.engineerId, t.phone] })]);

export const businessDetails = pgTable('business_details', {
  engineerId: uuid('engineer_id').primaryKey().references(() => engineers.id),
  details: jsonb('details').$type<BusinessDetails>().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const documents = pgTable('documents', {
  id: uuid('id').primaryKey().defaultRandom(),
  engineerId: uuid('engineer_id').notNull().references(() => engineers.id),
  type: text('type').notNull(),
  number: text('number').notNull(),
  customerName: text('customer_name').notNull(),
  customerPhone: text('customer_phone'),
  customerEmail: text('customer_email'),
  propertyAddress: text('property_address'),
  content: jsonb('content').$type<Record<string, unknown>>().notNull().default({}),
  status: text('status').$type<DocumentStatus>().notNull().default('draft'),
  shareToken: text('share_token').unique(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  sentAt: timestamp('sent_at', { withTimezone: true }),
  sharedAt: timestamp('shared_at', { withTimezone: true }),
  voidedAt: timestamp('voided_at', { withTimezone: true }),
  keepUntil: timestamp('keep_until', { withTimezone: true }).notNull(),
}, (t) => [unique().on(t.engineerId, t.number)]);

export const certReminders = pgTable('cert_reminders', {
  id: uuid('id').primaryKey().defaultRandom(),
  engineerId: uuid('engineer_id').notNull().references(() => engineers.id),
  documentId: uuid('document_id').notNull().unique().references(() => documents.id),
  phone: text('phone').notNull(),
  propertyAddress: text('property_address').notNull(),
  dueDate: text('due_date').notNull(),
  /**
   * sent = waiting for a reply; replied = they said YES; skipped = couldn't text them.
   * SR2 round offers: offered = waiting; choosing = sent two other days; unanswered = no reply after the nudge.
   */
  status: text('status').$type<'sent' | 'replied' | 'skipped' | 'offered' | 'choosing' | 'unanswered'>().notNull().default('sent'),
  enquiryId: uuid('enquiry_id').references(() => enquiries.id),
  sentAt: timestamp('sent_at', { withTimezone: true }).notNull().defaultNow(),
  /** SR2: when the one nudge went. */
  nudgedAt: timestamp('nudged_at', { withTimezone: true }),
  /** SR2: the other days offered after OTHER (first visit's start time). */
  choices: jsonb('choices').$type<{ date: string; time: string }[]>().notNull().default([]),
  /** SR2: customer phone + visit day; a landlord's properties on the same day share one text. */
  groupKey: text('group_key'),
});

export const customers = pgTable('customers', {
  id: uuid('id').primaryKey().defaultRandom(),
  engineerId: uuid('engineer_id').notNull().references(() => engineers.id),
  /** The name shown and printed: first name + surname, or the company name for agents and contractors. */
  name: text('name').notNull(),
  kind: text('kind').$type<CustomerKind>().notNull().default('homeowner'),
  firstName: text('first_name'),
  surname: text('surname'),
  companyName: text('company_name'),
  /** Letting agents: the landlord they act for (printed on records). */
  landlordName: text('landlord_name'),
  phone: text('phone'),
  email: text('email'),
  /** Address for the bill, in boxes: billingAddress is line 1 (house number and street). */
  billingAddress: text('billing_address'),
  billingLine2: text('billing_line2'),
  billingTown: text('billing_town'),
  billingPostcode: text('billing_postcode'),
  enquiryId: uuid('enquiry_id').references(() => enquiries.id),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const properties = pgTable('properties', {
  id: uuid('id').primaryKey().defaultRandom(),
  engineerId: uuid('engineer_id').notNull().references(() => engineers.id),
  customerId: uuid('customer_id').notNull().references(() => customers.id),
  /** Line 1: house number and street. */
  address: text('address').notNull(),
  line2: text('line2'),
  town: text('town'),
  postcode: text('postcode'),
  tenantName: text('tenant_name'),
  tenantPhone: text('tenant_phone'),
  rented: boolean('rented').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const callLogs = pgTable('call_logs', {
  id: uuid('id').primaryKey().defaultRandom(),
  engineerId: uuid('engineer_id').notNull().references(() => engineers.id),
  enquiryId: uuid('enquiry_id').references(() => enquiries.id),
  callSid: text('call_sid').notNull().unique(),
  kind: text('kind').$type<'inbound' | 'bridge'>().notNull(),
  answeredLive: boolean('answered_live').notNull().default(false),
  recordStarted: boolean('record_started').notNull().default(false),
  /** T1: set only while the app is ringing the engineer (real phones), to spot his phone diverting the call back. */
  caller: text('caller'),
  ringingSince: timestamp('ringing_since', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const processedEvents = pgTable('processed_events', {
  sid: text('sid').primaryKey(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

/** T1: one row per text sent today, for the daily limits. Kept a week. No bodies. sender = engineer id or 'platform'. */
export const smsLog = pgTable('sms_log', {
  id: uuid('id').primaryKey().defaultRandom(),
  sender: text('sender').notNull(),
  day: text('day').notNull(),
  lane: text('lane').$type<'normal' | 'login' | 'urgent'>().notNull(),
  toPhone: text('to_phone').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const optOuts = pgTable('opt_outs', {
  engineerId: uuid('engineer_id').notNull().references(() => engineers.id),
  phone: text('phone').notNull(),
}, (t) => [primaryKey({ columns: [t.engineerId, t.phone] })]);

export const loginCodes = pgTable('login_codes', {
  id: uuid('id').primaryKey().defaultRandom(),
  engineerId: uuid('engineer_id').notNull().references(() => engineers.id),
  codeHash: text('code_hash').notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  used: boolean('used').notNull().default(false),
  attempts: integer('attempts').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const simOutbox = pgTable('sim_outbox', {
  id: uuid('id').primaryKey().defaultRandom(),
  kind: text('kind').$type<'sms' | 'call' | 'email'>().notNull(),
  payload: jsonb('payload').$type<Record<string, unknown>>().notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

/** A2: houses found at a postcode, kept for 30 days. Shared by everyone – it's public address data. */
export const addressCache = pgTable('address_cache', {
  postcode: text('postcode').primaryKey(),
  addresses: jsonb('addresses').$type<{ line1: string; line2: string; town: string; postcode: string }[]>().notNull(),
  fetchedAt: timestamp('fetched_at', { withTimezone: true }).notNull().defaultNow(),
});

/** SR3: map point for a postcode, kept for a year. Shared by everyone – public postcode data, nothing about anyone. */
export const geoPoints = pgTable('geo_points', {
  postcode: text('postcode').primaryKey(),
  lat: doublePrecision('lat').notNull(),
  lng: doublePrecision('lng').notNull(),
  fetchedAt: timestamp('fetched_at', { withTimezone: true }).notNull().defaultNow(),
});

/** SR3: road minutes from one postcode to another, kept for 90 days. Shared, like geo_points. */
export const driveMinutes = pgTable('drive_minutes', {
  fromPostcode: text('from_postcode').notNull(),
  toPostcode: text('to_postcode').notNull(),
  minutes: integer('minutes').notNull(),
  fetchedAt: timestamp('fetched_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.fromPostcode, t.toPostcode] })]);

/** SR5: a day's road route, keyed by its postcodes in visiting order; raw minutes per leg and the road line. Kept 30 days. */
export const dayRoutes = pgTable('day_routes', {
  routeKey: text('route_key').primaryKey(),
  legMinutes: jsonb('leg_minutes').$type<number[]>().notNull(),
  line: jsonb('line').$type<[number, number][]>().notNull(),
  fetchedAt: timestamp('fetched_at', { withTimezone: true }).notNull().defaultNow(),
});

/** A2: how many addresses each engineer has looked up each day (London date), for the daily limit. */
export const addressLookups = pgTable('address_lookups', {
  engineerId: uuid('engineer_id').notNull().references(() => engineers.id),
  day: text('day').notNull(),
  count: integer('count').notNull().default(0),
}, (t) => [primaryKey({ columns: [t.engineerId, t.day] })]);

/** L1: another trade on one of the engineer's jobs, by private link (no account). */
export const jobGuests = pgTable('job_guests', {
  id: uuid('id').primaryKey().defaultRandom(),
  engineerId: uuid('engineer_id').notNull().references(() => engineers.id),
  enquiryId: uuid('enquiry_id').notNull().references(() => enquiries.id),
  name: text('name').notNull(),
  trade: text('trade').notNull(),
  phone: text('phone'),
  token: text('token').notNull().unique(),
  note: text('note').notNull().default(''),
  photoKeys: text('photo_keys').array().notNull().default([]),
  showAll: boolean('show_all').notNull().default(false),
  doneAt: timestamp('done_at', { withTimezone: true }),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

/** L1: an update on a job from a guest, or from the engineer (guestId null). */
export const jobUpdates = pgTable('job_updates', {
  id: uuid('id').primaryKey().defaultRandom(),
  engineerId: uuid('engineer_id').notNull().references(() => engineers.id),
  enquiryId: uuid('enquiry_id').notNull().references(() => enquiries.id),
  guestId: uuid('guest_id').references(() => jobGuests.id),
  text: text('text').notNull().default(''),
  photoKeys: text('photo_keys').array().notNull().default([]),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

/** L4: a task on a job. guestId null = Gary's own (or unassigned after the guest was removed). */
export const jobTasks = pgTable('job_tasks', {
  id: uuid('id').primaryKey().defaultRandom(),
  engineerId: uuid('engineer_id').notNull().references(() => engineers.id),
  enquiryId: uuid('enquiry_id').notNull().references(() => enquiries.id),
  title: text('title').notNull(),
  guestId: uuid('guest_id').references(() => jobGuests.id),
  unassignedFrom: text('unassigned_from'),
  doneAt: timestamp('done_at', { withTimezone: true }),
  position: integer('position').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

/** L4: a read-only link for someone who needs to know how the job is going (landlord, agent, council, solicitor...). */
export const jobViewers = pgTable('job_viewers', {
  id: uuid('id').primaryKey().defaultRandom(),
  engineerId: uuid('engineer_id').notNull().references(() => engineers.id),
  enquiryId: uuid('enquiry_id').notNull().references(() => enquiries.id),
  role: text('role').notNull(),
  name: text('name').notNull(),
  phone: text('phone'),
  email: text('email'),
  token: text('token').notNull().unique(),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

/** L3: works orders, surveys and materials lists Gary adds. `read` has one entry per order found; `jobIds` the job made from each. */
export const surveys = pgTable('surveys', {
  id: uuid('id').primaryKey().defaultRandom(),
  engineerId: uuid('engineer_id').notNull().references(() => engineers.id),
  fileKeys: text('file_keys').array().notNull().default([]),
  text: text('text'),
  read: jsonb('read').$type<ReadSurvey[]>().notNull().default([]),
  jobIds: jsonb('job_ids').$type<(string | null)[]>().notNull().default([]),
  status: text('status').$type<'new' | 'job_created' | 'dismissed'>().notNull().default('new'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export type Engineer = typeof engineers.$inferSelect;
export type Survey = typeof surveys.$inferSelect;
export type Booking = typeof bookings.$inferSelect;
export type Customer = typeof customers.$inferSelect;
export type Property = typeof properties.$inferSelect;
export type Document = typeof documents.$inferSelect;
export type Enquiry = typeof enquiries.$inferSelect;
export type JobGuest = typeof jobGuests.$inferSelect;
export type JobTask = typeof jobTasks.$inferSelect;
export type JobViewer = typeof jobViewers.$inferSelect;
export type JobUpdate = typeof jobUpdates.$inferSelect;

/** L2: someone who asked to try Plumbers Mate, tagged to the engineer whose link they came from. Matt's admin data. */
export const referralLeads = pgTable('referral_leads', {
  id: uuid('id').primaryKey().defaultRandom(),
  referrerId: uuid('referrer_id').references(() => engineers.id),
  name: text('name').notNull(),
  phone: text('phone').notNull(),
  trade: text('trade').notNull(),
  postcode: text('postcode'),
  source: text('source').notNull().default('direct'),
  selfReferral: boolean('self_referral').notNull().default(false),
  alreadyUser: boolean('already_user').notNull().default(false),
  status: text('status').notNull().default('new'),
  rewardGivenAt: timestamp('reward_given_at', { withTimezone: true }),
  textedAt: timestamp('texted_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});
export type ReferralLead = typeof referralLeads.$inferSelect;

/** RD: a route day – one day's list of addresses, with AM/PM windows. */
export const contracts = pgTable('contracts', {
  id: uuid('id').primaryKey().defaultRandom(),
  engineerId: uuid('engineer_id').notNull().references(() => engineers.id),
  name: text('name').notNull(),
  cisRate: integer('cis_rate').notNull().default(20),
  rates: jsonb('rates').$type<import('@/domain/contract-pay').ContractRates>().notNull().default({ lgsr: 0, service: 0, repair: 0, other: 0, noAccess: 0 }),
  active: boolean('active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});
export type Contract = typeof contracts.$inferSelect;

export const contractPayments = pgTable('contract_payments', {
  id: uuid('id').primaryKey().defaultRandom(),
  engineerId: uuid('engineer_id').notNull().references(() => engineers.id),
  contractId: uuid('contract_id').notNull().references(() => contracts.id),
  weekStart: text('week_start').notNull(),
  amountPence: integer('amount_pence').notNull(),
  receivedOn: text('received_on').notNull(),
  note: text('note'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});
export type ContractPayment = typeof contractPayments.$inferSelect;

export const routeDays = pgTable('route_days', {
  id: uuid('id').primaryKey().defaultRandom(),
  engineerId: uuid('engineer_id').notNull().references(() => engineers.id),
  contractId: uuid('contract_id').references(() => contracts.id),
  day: text('day').notNull(),
  title: text('title').notNull().default(''),
  startPostcode: text('start_postcode').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});
export type RouteDay = typeof routeDays.$inferSelect;

export const routeStops = pgTable('route_stops', {
  id: uuid('id').primaryKey().defaultRandom(),
  engineerId: uuid('engineer_id').notNull().references(() => engineers.id),
  dayId: uuid('day_id').notNull().references(() => routeDays.id, { onDelete: 'cascade' }),
  position: integer('position').notNull(),
  ref: text('ref'),
  address: text('address').notNull(),
  postcode: text('postcode'),
  slot: text('slot').$type<'am' | 'pm' | 'any'>().notNull(),
  status: text('status').$type<'todo' | 'done' | 'no_access' | 'later'>().notNull().default('todo'),
  reason: text('reason'),
  note: text('note'),
  photoKeys: text('photo_keys').array().notNull().default([]),
  finishedAt: timestamp('finished_at', { withTimezone: true }),
  jobType: text('job_type').$type<import('@/domain/route-day').JobType>().notNull().default('lgsr'),
  payPence: integer('pay_pence'),
});
export type RouteStop = typeof routeStops.$inferSelect;
