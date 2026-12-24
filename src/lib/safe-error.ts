/**
 * What went wrong, safe to put in the log: the kind of error and its code only. Database and network errors can carry
 * the values they were given (phone numbers, message bodies), so their own words are never logged from phone code.
 */
export function safeError(e: unknown): string {
  const err = e as { name?: string; code?: unknown; cause?: { name?: string; code?: unknown } } | null;
  const code = err?.code ?? err?.cause?.code;
  return [err?.name || 'Error', typeof code === 'string' || typeof code === 'number' ? `(${code})` : ''].filter(Boolean).join(' ');
}
