import type { Messenger, Telephony } from '../types';
import { normalisePhone } from '@/domain/phone';
import { TwilioError, type TwilioClient } from './client';

/**
 * Texts from the engineer's business number. If Twilio may have taken the text but didn't say so (timeout, 5xx), it
 * counts as sent: one text that might be missing is better than a customer getting the same one twice.
 */
export function twilioMessenger(client: TwilioClient): Messenger {
  const unconfirmed = () => {
    console.warn('A text wasn’t confirmed by Twilio. Not sending it again.');
    return { sid: `unconfirmed_${crypto.randomUUID()}` };
  };
  return {
    async send({ from, to, body }) {
      try {
        // SmartEncoded swaps curly quotes and long dashes for plain ones, so a text isn't charged as three.
        const sid = await client.create('Messages', { From: from, To: to, Body: body, SmartEncoded: 'true' });
        return sid ? { sid } : unconfirmed();
      } catch (e) {
        if (e instanceof TwilioError && e.maybeDone) return unconfirmed();
        throw e;
      }
    },
  };
}

/** Ordinary UK landlines and mobiles only: never premium, personal (070) or pager (076) numbers, or anywhere abroad. */
export function safeToRing(phone: string): boolean {
  const n = normalisePhone(phone);
  return !!n && /^\+44(1|2|3|7[1-57-9]|80)/.test(n);
}

/**
 * Call-back bridge: Twilio rings the engineer; he presses a key (so his voicemail, or a divert, never gets put through
 * to a customer) and then the customer is rung, seeing the business number.
 */
export function twilioTelephony(client: TwilioClient, appUrl: string): Telephony {
  return {
    real: true,
    recordingGraceMs: 5000,
    async startBridgedCall(p) {
      if (!safeToRing(p.customer)) throw new Error('We can’t ring that number from here. Ring it from your own phone.');
      const q = new URLSearchParams({ enquiry: p.enquiryId, engineer: p.engineerId ?? '' });
      try {
        const sid = await client.create('Calls', {
          From: p.callerId, To: p.engineerMobile, Method: 'POST', Timeout: '25',
          Url: `${appUrl.replace(/\/+$/, '')}/api/voice/bridge-screen?${q}`,
        });
        return { callSid: sid ?? `unconfirmed_${crypto.randomUUID()}` };
      } catch (e) {
        console.error('Call back failed:', e instanceof TwilioError ? e.message : 'Error');
        throw new Error('The call didn’t go through. Try again, or ring them from your own phone.');
      }
    },
  };
}
