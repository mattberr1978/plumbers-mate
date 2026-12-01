/**
 * Gas warning notice: the form's shape, what must be answered before it can be sent, and how it prints.
 * The two classifications are the Gas Safe "Gas Industry Unsafe Situations Procedure" labels. Don't add others.
 */
import { hasInk, longDate, type Signature } from './gsr';

export type Classification = 'ID' | 'AR';
export type ActionTaken = 'turned_off' | 'disconnected' | 'labelled';

export const CLASSIFICATIONS: Record<Classification, string> = { ID: 'Immediately Dangerous (ID)', AR: 'At Risk (AR)' };
export const ACTIONS: Record<ActionTaken, string> = { turned_off: 'Turned off', disconnected: 'Disconnected', labelled: 'Labelled as unsafe' };

export interface WarningNotice {
  classification: Classification | null;
  /** The gas safety record this came from, if any (document id and number). */
  recordId?: string;
  recordNumber?: string;
  customerName: string;
  propertyAddress: string;
  /** The day of the notice (YYYY-MM-DD). */
  date: string;
  /** The appliance or pipework: where it is and what it is. */
  location: string;
  appliance: string;
  whatsWrong: string;
  action: ActionTaken | null;
  /** Did the customer refuse permission to make it safe? null = not answered. */
  permissionRefused: boolean | null;
  /** Gas escape or carbon monoxide involved (ID only) – the engineer must report it under RIDDOR. */
  riddor: boolean;
  engineerName?: string;
  engineerSignature: Signature | null;
  customerSignature: Signature | null;
}

export const blankNotice = (date: string): WarningNotice => ({
  classification: null, customerName: '', propertyAddress: '', date, location: '', appliance: '', whatsWrong: '', action: null,
  permissionRefused: null, riddor: false, engineerSignature: null, customerSignature: null,
});

/** What still needs answering before the notice can be sent (empty = ready). */
export function noticeProblems(n: WarningNotice): string[] {
  const p: string[] = [];
  if (!n.classification) p.push('Immediately Dangerous or At Risk');
  if (!n.customerName.trim()) p.push('Customer name');
  if (!n.propertyAddress.trim()) p.push('Property address');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(n.date)) p.push('Date');
  if (!n.appliance.trim()) p.push('What the appliance or pipework is');
  if (!n.whatsWrong.trim()) p.push('What is wrong');
  if (!n.action) p.push('What you did (turned off, disconnected or labelled)');
  if (n.permissionRefused === null) p.push('Did the customer refuse permission to make it safe?');
  if (!hasInk(n.engineerSignature)) p.push('Your signature');
  return p;
}

/** The RIDDOR box only applies to Immediately Dangerous. */
export const riddorApplies = (n: WarningNotice) => n.classification === 'ID' && n.riddor;

export function noticeSections(n: WarningNotice): { heading: string; rows: [string, string][] }[] {
  const cls = n.classification ? CLASSIFICATIONS[n.classification] : '—';
  const out: { heading: string; rows: [string, string][] }[] = [];
  out.push({ heading: 'Warning', rows: [
    ['Classification', cls.toUpperCase()],
    ['Date', longDate(n.date)],
    ...(n.recordNumber ? [['Gas safety record', n.recordNumber] as [string, string]] : []),
  ] });
  out.push({ heading: 'The problem', rows: [
    ['Where', n.location], ['Appliance or pipework', n.appliance], ['What is wrong', n.whatsWrong],
  ].filter(([, v]) => v) as [string, string][] });
  out.push({ heading: 'What was done', rows: [
    ['Action taken', n.action ? ACTIONS[n.action] : '—'],
    ['Permission to make safe', n.permissionRefused ? 'REFUSED by the customer. The appliance has not been made safe and should not be used until it has been put right by a Gas Safe registered engineer.' : 'Not refused'],
    ...(riddorApplies(n) ? [['RIDDOR', 'Gas escape or carbon monoxide involved. This is reportable to the HSE under RIDDOR.'] as [string, string]] : []),
  ] });
  return out;
}

/** The notice stored inside a document's content (null if there isn't one). */
export function noticeFromContent(content: Record<string, unknown>): WarningNotice | null {
  const n = content.notice as WarningNotice | undefined;
  return n && typeof n === 'object' && 'classification' in n ? n : null;
}
