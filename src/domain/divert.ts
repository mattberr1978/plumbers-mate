/**
 * The codes a UK mobile uses to send calls elsewhere. Standard on every network; checked Dec 2026 against Vodafone UK's
 * help page (**61* / **67* / **62*, number as +44) and O2's own community guide. Must still be tested on each phone.
 * https://www.vodafone.co.uk/business/help/mobile-services/manage-call-diverts
 */
export const DIVERTS = [
  { code: '61', when: 'You don’t answer' },
  { code: '67', when: 'You’re on another call' },
  { code: '62', when: 'No signal or phone off' },
] as const;

export const divertOn = (code: string, businessNumber: string) => `**${code}*${businessNumber}#`;
export const divertOff = (code: string) => `##${code}#`;
/** A # in a link has to be written %23 or the phone drops it. */
export const dialLink = (code: string) => `tel:${code.replaceAll('#', '%23')}`;

/** Apple blocks links with * or # in them, so an iPhone gets Copy instead of Dial. */
export const isIphone = (userAgent: string | null) => /iPhone|iPad|iPod/.test(userAgent ?? '');
