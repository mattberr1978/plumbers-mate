export type DocumentStatus = 'draft' | 'sent' | 'paid' | 'void';

/** Kinds of document and the prefix of their number sequence. Later jobs (certificates, invoices) add their own. */
export const DOCUMENT_TYPES = {
  sample: { label: 'Sample document', prefix: 'DOC' },
  gas_safety_record: { label: 'Landlord gas safety record', prefix: 'GSR' },
  warning_notice: { label: 'Gas warning notice', prefix: 'WN' },
  service_record: { label: 'Boiler service record', prefix: 'SVC' },
  invoice: { label: 'Invoice', prefix: 'INV' },
} as const;
export type DocumentType = keyof typeof DOCUMENT_TYPES;

/** Documents must be kept at least this long. */
export const KEEP_YEARS = 3;

export function documentNumber(prefix: string, n: number): string {
  return `${prefix}-${String(n).padStart(4, '0')}`;
}

/** The highest number used so far in a list of numbers like GSR-0007 (0 if none). */
export function highestNumber(numbers: string[]): number {
  return numbers.reduce((m, s) => Math.max(m, Number(/-(\d+)$/.exec(s)?.[1] ?? 0)), 0);
}
