import type { Db } from '@/db/client';
import { simOutbox } from '@/db/schema';
import type { Emailer, Messenger, Telephony } from '../types';

export function fakeMessenger(db: Db): Messenger {
  return {
    async send({ from, to, body, channel }) {
      const sid = `SMfake_${crypto.randomUUID()}`;
      // F1: a WhatsApp reply is marked so the outbox shows it as WhatsApp; ordinary texts have no channel.
      await db.insert(simOutbox).values({ kind: 'sms', payload: { from, to, body, sid, ...(channel ? { channel } : {}) } });
      return { sid };
    },
  };
}

export function fakeTelephony(db: Db): Telephony {
  return {
    async startBridgedCall({ engineerMobile, customer, callerId, enquiryId }) {
      const callSid = `CAfake_${crypto.randomUUID()}`;
      await db.insert(simOutbox).values({ kind: 'call', payload: { engineerMobile, customer, callerId, enquiryId, callSid } });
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
