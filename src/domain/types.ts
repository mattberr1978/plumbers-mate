export const JOB_TYPES = ['no_heat', 'service_cert', 'install', 'plumbing', 'other'] as const;
export type JobType = (typeof JOB_TYPES)[number];
/** manual = a job Gary added himself (J2): never counted as a missed call caught. whatsapp = F1, the simulator only for now. */
export const ENQUIRY_SOURCES = ['call', 'missed_call', 'web_form', 'sms', 'manual', 'whatsapp'] as const;
export type EnquirySource = (typeof ENQUIRY_SOURCES)[number];
export type EnquiryStatus = 'open' | 'snoozed' | 'done' | 'declined' | 'booked';
/** pencilled = next year's visit put in automatically from a record, not yet confirmed by the customer (B4). */
export type BookingStatus = 'booked' | 'pencilled' | 'cancelled' | 'done';
export type Outcome = 'won' | 'lost' | 'not_suitable';
export type PhoneKind = 'mobile' | 'landline' | 'withheld';
export type TemplateKey = 'ack' | 'postcodeRequest' | 'installLink' | 'photoLink' | 'faultCodeAsk' | 'missedCall' | 'decline' | 'urgentAlert' | 'digest' | 'bookingConfirm' | 'bookingCancel' | 'invoiceReminder' | 'bookingReminder' | 'weeklyReport' | 'guestInvite' | 'viewerInvite';

export interface AnsweringWindow { days: number[]; from: string; to: string }

/** SR1: which areas (postcode districts) Gary services on which weekdays (1=Mon..6=Sat), how many a day, from when. */
export interface RoundsSettings {
  /** Old service-days-by-area setting (removed 16 Dec 2026: days now build up on their own). Ignored if still stored. */
  areas?: { outcode: string; days: number[] }[];
  perDay: number;
  start: string;
  /** SR5: London traffic added to driving times (1 none · 1.3 normal · 1.5 heavy). Missing = 1.3 (Assumed). */
  trafficFactor?: number;
}

/** Assumed defaults (Gary, 11 Dec 2026: about 7 services a day). */
export const DEFAULT_ROUNDS: RoundsSettings = { perDay: 7, start: '09:00' };

export interface EngineerSettings {
  ringSeconds: number;
  callbackFrom: string; // 'HH:mm'
  workdays: number[]; // 0=Sun..6=Sat
  answeringHours: AnsweringWindow[];
  digestTime: string; // 'HH:mm'
  lastDigestAt: string | null;
  /** When the Monday "calls you'd have missed" text last went out (feature weeklyReport). */
  lastWeeklyReportAt?: string | null;
  urgentAlert: boolean;
  /** Text straight away about big jobs (new boiler etc.). Missing = on. Only used while the bigJobAlert feature is on. */
  bigJobAlert?: boolean;
  /** Link customers are sent after a Done job (feature reviewRequest). Blank = nothing is sent. */
  reviewLink?: string;
  travelBands: { green: number; amber: number; max: number };
  retentionDays: number;
  templates: Partial<Record<TemplateKey, string>>;
  /** Ring the engineer's mobile during their hours before the answerphone. */
  ringThrough: boolean;
  /** T1: his own network sends the calls he misses to the business number, so the app never rings his mobile for a customer. */
  divertCalls?: boolean;
  /** Today-only override: free = ring all day, busy = answerphone all day. `until` is an ISO instant (next London midnight). */
  override: { mode: 'free' | 'busy'; until: string } | null;
  /** Away (holiday / days off) until this London date (YYYY-MM-DD), exclusive. */
  away: { until: string } | null;
  /** Feature flags switched for this engineer (see src/domain/features.ts). Missing = use the default. */
  features?: Record<string, boolean>;
  /** C5: secret in the private phone-calendar address (feature calendarFeed). Reset to make the old link stop working. */
  calendarSecret?: string;
  /** Invoice choices (feature invoices): the next invoice number to use, and the quick-add items. */
  invoice?: { startNumber?: number; /** Invoice number prefix (I3, Assumed: one prefix; missing = INV). */ prefix?: string; quickItems?: { description: string; pricePence: number }[]; /** Text once, 7 days after the due date (Assumed: off). */ autoReminder?: boolean };
  /** Day settings (feature serviceRounds): visits a day, start time, London traffic. */
  rounds?: RoundsSettings;
}

export interface Branding {
  ownerFirstName: string;
  areas: string[];
  reviews: { author: string; text: string }[];
  /** Demo only for now: the full logo (name included) for the website header, and its square mark for small spaces. */
  logoUrl?: string;
  markUrl?: string;
  primaryColor?: string;
  /** A few plain sentences about the engineer, in their words. Shown in "Meet …" when present. */
  about?: string;
  /** Job photos the engineer has chosen for "Recent work" on the website (W2). Missing or empty = the section is hidden. */
  workPhotos?: { url: string; caption: string; width?: number; height?: number }[];
}

export const DEFAULT_SETTINGS: EngineerSettings = {
  ringSeconds: 20,
  callbackFrom: '15:00',
  workdays: [1, 2, 3, 4, 5],
  answeringHours: [{ days: [1, 2, 3, 4, 5], from: '15:00', to: '19:00' }],
  digestTime: '15:00',
  lastDigestAt: null,
  urgentAlert: false,
  bigJobAlert: true,
  travelBands: { green: 20, amber: 40, max: 60 },
  retentionDays: 365,
  templates: {},
  ringThrough: true,
  override: null,
  away: null,
};
