import { isUkMobile, normalisePhone } from './phone';

/** Links that open the phone's own apps (E2). Pure; the UI decides which to show. */

export function trimForLink(body: string, max = 1000): string {
  if (body.length <= max) return body;
  const cut = body.slice(0, max - 1);
  const at = cut.lastIndexOf(' ');
  return `${(at > max / 2 ? cut.slice(0, at) : cut).trimEnd()}…`;
}

export function callLink(phone: string): string | null {
  const n = normalisePhone(phone);
  return n ? `tel:${n}` : null;
}

function mobile(phone: string): string | null {
  const n = normalisePhone(phone);
  return isUkMobile(n) ? n : null;
}

export function smsLink(phone: string, body: string): string | null {
  const n = mobile(phone);
  return n ? `sms:${n}?&body=${encodeURIComponent(trimForLink(body))}` : null;
}

export function whatsAppLink(phone: string, body: string): string | null {
  const n = mobile(phone);
  return n ? `https://wa.me/${n.slice(1)}?text=${encodeURIComponent(trimForLink(body))}` : null;
}

export function emailLink(to: string, subject: string, body: string): string | null {
  const a = (to ?? '').trim();
  if (!a) return null;
  return `mailto:${a}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

export function directionsLink(address: string): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(address)}`;
}

const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/([,;])/g, '\\$1');

export function vCard(c: { name: string; phone: string | null; email: string | null; address: string | null }): string {
  const tel = c.phone ? normalisePhone(c.phone) ?? c.phone : null;
  const lines = ['BEGIN:VCARD', 'VERSION:3.0', `FN:${esc(c.name)}`, `N:${esc(c.name)};;;;`];
  if (tel) lines.push(`TEL;TYPE=CELL:${tel}`);
  if (c.email) lines.push(`EMAIL:${esc(c.email)}`);
  if (c.address) lines.push(`ADR;TYPE=HOME:;;${esc(c.address)};;;;`);
  lines.push('NOTE:Plumbers Mate customer', 'END:VCARD');
  return `${lines.join('\r\n')}\r\n`;
}
