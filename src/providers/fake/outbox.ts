import type { Db } from '@/db/client';
import { simOutbox } from '@/db/schema';
import type { Emailer, Messenger, Telephony } from '../types';

export function fakeMessenger(db: Db): Messenger {
  return {
    async send(msg) {
      const sid = `SMfake_${crypto.randomUUID()}`;
      await db.insert(simOutbox).values({ kind: 'sms', payload: { ...msg, sid } });
      return { sid };
    },
  };
}

export function fakeTelephony(db: Db): Telephony {
  return {
    async startBridgedCall(p) {
      const callSid = `CAfake_${crypto.randomUUID()}`;
      await db.insert(simOutbox).values({ kind: 'call', payload: { ...p, callSid } });
      return { callSid };
    },
  };
}

export function fakeEmailer(db: Db): Emailer {
  return {
    async send(msg) {
      const id = `EMfake_${crypto.randomUUID()}`;
      await db.insert(simOutbox).values({ kind: 'email', payload: { ...msg, id } });
      return { id };
    },
  };
}
