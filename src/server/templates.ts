import type { Engineer } from '@/db/schema';
import type { TemplateKey } from '@/domain/types';

export const DEFAULT_TEMPLATES: Record<TemplateKey, string> = {
  ack: 'Thanks, {business} has your details. {first} will call you back {ackPhrase}. If you smell gas call 0800 111 999.',
  postcodeRequest: 'To help {first} plan the route, please reply with your postcode.',
  installLink: 'For a quicker quote, add a few photos of your boiler here: {link}',
  photoLink: 'Could you send a photo of your boiler, the data badge (the sticker with the model) if you can see it, and the pipes underneath? {link}',
  faultCodeAsk: 'If your boiler is showing a code (e.g. F28 or EA), reply with it and the make – it helps {first} bring the right parts.',
  missedCall: 'Sorry we missed you – reply with your name, postcode and what you need, or {first} will call you back {ackPhrase}.',
  decline: "Sorry, {first} isn't able to help with this one. Thanks for getting in touch.",
  urgentAlert: 'URGENT no heat: {who}, {where}. {link}',
  digest: '{business}: {summary}. {link}',
  bookingConfirm: "{business}: you're booked for {day} {slot}. {first} will text when they're on their way. Reply here if you need to change it.",
  invoiceReminder: '{business}: a friendly reminder that invoice {number} for {amount} was due on {due}. You can see it and how to pay here: {link} Thanks, {first}',
  bookingReminder: 'Reminder: {business} is booked for tomorrow {slot}. Reply here if you need to change it.',
  weeklyReport: '{business}: last week {summary} {link}',
  guestInvite: '{first} from {business} has added you to a job at {where}: {link}',
  viewerInvite: '{business} has shared the progress of the job at {where} with you: {link}',
  bookingCancel: '{business}: sorry, we have had to cancel your booking for {day} {slot}. {first} will be in touch to sort a new time.',
};

export function render(eng: Engineer, key: TemplateKey, vars: Record<string, string> = {}): string {
  const tpl = eng.settings.templates?.[key] ?? DEFAULT_TEMPLATES[key];
  const all: Record<string, string> = { business: eng.businessName, first: eng.branding.ownerFirstName || eng.businessName, ...vars };
  return tpl.replace(/\{(\w+)\}/g, (m, k: string) => (k in all ? all[k] : m));
}
