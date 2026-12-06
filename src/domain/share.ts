import { formatMoney } from './invoices';

/** D2: the wording Gary's phone shows when he shares a document, and the email fallback. Pure, so it's easy to test. */
export interface ShareInput {
  type: string;
  number: string;
  tradingName: string;
  /** Used for the "Thanks, Gary" sign-off. */
  firstName: string;
  address?: string | null;
  totalPence?: number;
  /** London date YYYY-MM-DD. */
  dueDate?: string;
  nextDue?: string | null;
  bank?: { accountName: string; sortCode: string; accountNumber: string } | null;
}

const shortDate = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

const NAMES: Record<string, string> = { gas_safety_record: 'gas safety record', service_record: 'boiler service record', warning_notice: 'gas warning notice' };

export function shareText(i: ShareInput): { title: string; text: string } {
  const sign = `Thanks, ${i.firstName || i.tradingName}`;
  if (i.type === 'invoice') {
    const title = `Invoice ${i.number} from ${i.tradingName}`;
    const lines = [`${title} – ${formatMoney(i.totalPence ?? 0)}${i.dueDate ? `, please pay by ${shortDate(i.dueDate)}` : ''}`];
    if (i.bank && (i.bank.sortCode || i.bank.accountNumber)) {
      lines.push('', 'Bank details:');
      if (i.bank.accountName) lines.push(i.bank.accountName);
      if (i.bank.sortCode) lines.push(`Sort code ${i.bank.sortCode}`);
      if (i.bank.accountNumber) lines.push(`Account number ${i.bank.accountNumber}`);
      lines.push(`Reference ${i.number}`);
    }
    return { title, text: [...lines, '', sign].join('\n') };
  }
  const name = NAMES[i.type] ?? 'document';
  const title = `${i.number} from ${i.tradingName}`;
  const first = `Your ${name}${i.address ? ` for ${i.address}` : ''}${i.nextDue ? ` – next check due by ${shortDate(i.nextDue)}` : ''}.`;
  return { title, text: [first, '', sign].join('\n') };
}

/** `INV-0042 Gary Gas.pdf`, with anything a file name can't hold swapped for a dash. */
export const shareFileName = (number: string, tradingName: string) => `${number} ${tradingName}`.replace(/[\\/:*?"<>|]/g, '-').trim() + '.pdf';

/** Fallback where files can't be shared: the email app with the subject, message and private link filled in. */
export function mailtoLink(to: string | null, subject: string, text: string, url: string): string {
  const q = `subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(`${text}\n\nSee it online: ${url}`)}`;
  return `mailto:${to ? encodeURIComponent(to).replace(/%40/g, '@') : ''}?${q}`;
}
