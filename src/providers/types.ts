import type { ReadSurvey } from '@/domain/survey';
import type { Point } from '@/domain/route';

/** `kind` lets the live spend guard give log-in codes and gas alerts their own limits.
 *  channel 'whatsapp' (F1): a reply to a WhatsApp enquiry; left out for ordinary texts. */
export interface SmsMessage { from: string; to: string; body: string; kind?: string; channel?: 'whatsapp' }
export interface Messenger { send(msg: SmsMessage): Promise<{ sid: string }> }

export interface EmailMessage { to: string; subject: string; body: string }
/** `available: false` = not set up (live copy): screens hide the email button. */
export interface Emailer { available?: boolean; send(msg: EmailMessage): Promise<{ id: string }> }

export interface BridgeRequest { engineerMobile: string; customer: string; callerId: string; enquiryId: string; engineerId?: string }
export interface Telephony {
  startBridgedCall(p: BridgeRequest): Promise<{ callSid: string }>;
  /** Real phone calls (Twilio), not the simulator: turns on loop checks, the British voice and later transcripts. */
  real?: boolean;
  /** Real calls: how long to wait after a hang-up for a voicemail to turn up before calling it a missed call. */
  recordingGraceMs?: number;
}

/** `later: true` = the words come by themselves to /api/voice/transcription; transcribe() then gives null. */
export interface Transcriber { later?: boolean; transcribe(recordingUrl: string): Promise<string | null> }

export interface TravelTime {
  minutesFrom(baseOutcode: string, destPostcode: string): Promise<number | null>;
  /** Driving minutes from one area to another (C6 day plan); null when unknown. */
  minutesBetween(fromOutcode: string, toOutcode: string): Promise<number | null>;
}

/**
 * SR3: map points and road times. Only postcodes (and the map points they give) ever leave the app –
 * never names, house numbers or phone numbers.
 */
export interface Geo {
  /** Map points for full postcodes; ones it doesn't know are simply missing. */
  points(postcodes: string[]): Promise<Map<string, Point>>;
  /** The middle of a postcode district (SE12). */
  outcodePoint(outcode: string): Promise<Point | null>;
  /** Road minutes between every pair of points; null = no road data (use the estimate). */
  roadMinutes(points: Point[]): Promise<(number | null)[][] | null>;
  /**
   * SR5: the driving route through the points in this order – seconds for each leg (points.length - 1 of them) and the
   * road line as [lng, lat] pairs. null = no road data (draw a straight line, use estimates).
   */
  route(points: Point[]): Promise<{ legSeconds: number[]; line: [number, number][] } | null>;
}

export interface PostcodeInfo { postcode: string; outcode: string; areaName: string | null }
export interface PostcodeLookup { lookup(pc: string): Promise<PostcodeInfo | null> }

/** One house or flat at a postcode, already split into the four address boxes. */
export interface FoundAddress { line1: string; line2: string; town: string; postcode: string }
/** Finds the houses at a postcode (Royal Mail PAF data in real life). postcodes.io can't do this – it has no house numbers. */
export interface AddressFinder { available?: boolean; find(postcode: string): Promise<FoundAddress[]> }

export interface StoredFile { data: Uint8Array; contentType: string }
export interface FileStore {
  put(key: string, data: Uint8Array, contentType: string): Promise<void>;
  get(key: string): Promise<StoredFile | null>;
  delete(key: string): Promise<void>;
}

export type Flag = 'gas_smell' | 'no_heat' | 'leak' | 'vulnerable' | 'big_job';
export const FLAGS: Flag[] = ['gas_smell', 'no_heat', 'leak', 'vulnerable', 'big_job'];
export interface Reading {
  customerName: string | null;
  address: string | null;
  postcode: string | null;
  summary: string | null;
  boilerMake: string | null;
  flags: Flag[];
}
/** Pulls who/where/what out of an enquiry's free text, for the engineer only. */
export interface ReadContext { engineerFirstName?: string }
export interface Reader { name: 'rules' | 'claude'; read(text: string, ctx?: ReadContext): Promise<Reading> }

/** L3: reads a works order / survey / materials list (text, or photos for the AI reader). One result per order found. */
export interface SurveyReaderInput { text?: string; images?: Uint8Array[] }
export interface SurveyReader { name: 'fake' | 'anthropic'; read(input: SurveyReaderInput): Promise<ReadSurvey[]> }

export interface Providers {
  messenger: Messenger;
  email: Emailer;
  telephony: Telephony;
  transcriber: Transcriber;
  travel: TravelTime;
  geo: Geo;
  postcodes: PostcodeLookup;
  addresses: AddressFinder;
  files: FileStore;
  reader: Reader;
  surveyReader: SurveyReader;
}
