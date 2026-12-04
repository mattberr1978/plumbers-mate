import { formatPhone, telHref } from '@/domain/customer';

/** A phone number shown as 07700 900321 that rings it when tapped. */
export function PhoneLink({ phone, className = '' }: { phone: string | null | undefined; className?: string }) {
  if (!phone) return null;
  return <a href={telHref(phone)} className={`font-semibold underline ${className}`}>{formatPhone(phone)}</a>;
}
