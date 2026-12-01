export interface SmsMessage { from: string; to: string; body: string }
export interface Messenger { send(msg: SmsMessage): Promise<{ sid: string }> }

export interface EmailMessage { to: string; subject: string; body: string }
export interface Emailer { send(msg: EmailMessage): Promise<{ id: string }> }

export interface BridgeRequest { engineerMobile: string; customer: string; callerId: string; enquiryId: string }
export interface Telephony { startBridgedCall(p: BridgeRequest): Promise<{ callSid: string }> }

export interface Transcriber { transcribe(recordingUrl: string): Promise<string | null> }

export interface TravelTime { minutesFrom(baseOutcode: string, destPostcode: string): Promise<number | null> }

export interface PostcodeInfo { postcode: string; outcode: string; areaName: string | null }
export interface PostcodeLookup { lookup(pc: string): Promise<PostcodeInfo | null> }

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

export interface Providers {
  messenger: Messenger;
  email: Emailer;
  telephony: Telephony;
  transcriber: Transcriber;
  travel: TravelTime;
  postcodes: PostcodeLookup;
  files: FileStore;
  reader: Reader;
}
