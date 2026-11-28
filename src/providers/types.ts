export interface SmsMessage { from: string; to: string; body: string }
export interface Messenger { send(msg: SmsMessage): Promise<{ sid: string }> }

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

export interface Providers {
  messenger: Messenger;
  telephony: Telephony;
  transcriber: Transcriber;
  travel: TravelTime;
  postcodes: PostcodeLookup;
  files: FileStore;
}
