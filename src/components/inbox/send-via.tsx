'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { callLink, emailLink, smsLink, whatsAppLink } from '@/domain/phone-apps';
import { recordSentViaPhone } from '@/app/(engineer)/inbox/phone-apps-actions';

type Via = 'call' | 'messages' | 'whatsapp' | 'email';
const LABEL: Record<Via, string> = { call: 'Call from my phone', messages: 'My Messages', whatsapp: 'WhatsApp', email: 'Email' };

/** E2: send or call from the phone's own apps, words already written. The business-number button (if any) stays first. */
export function SendVia({ kind, phone, phoneKind, email, subject, body, optedOut, enquiryId, businessSend }: {
  kind: string; phone: string | null; phoneKind: 'mobile' | 'landline' | 'withheld' | null; email: string | null;
  subject: string; body: string; optedOut: boolean; enquiryId: string | null; businessSend?: ReactNode;
}) {
  const [last, setLast] = useState<Via | null>(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => { try { setLast(localStorage.getItem(`pm_sendvia_${kind}`) as Via | null); } catch { /* private mode */ } }, [kind]);

  const canText = !!phone && phoneKind === 'mobile' && !optedOut;
  const links: { via: Via; href: string }[] = [];
  const call = phone ? callLink(phone) : null;
  if (call) links.push({ via: 'call', href: call });
  const sms = canText ? smsLink(phone!, body) : null;
  if (sms) links.push({ via: 'messages', href: sms });
  const wa = canText ? whatsAppLink(phone!, body) : null;
  if (wa) links.push({ via: 'whatsapp', href: wa });
  const mail = email ? emailLink(email, subject, body) : null;
  if (mail) links.push({ via: 'email', href: mail });
  links.sort((a, b) => (a.via === last ? -1 : b.via === last ? 1 : 0));

  const used = (via: Via) => {
    try { localStorage.setItem(`pm_sendvia_${kind}`, via); } catch { /* ignore */ }
    void recordSentViaPhone(enquiryId, via, kind, via === 'call' ? 'Called from own phone' : body).catch(() => undefined);
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(body); setCopied(true); } catch { /* ignore */ }
  };

  return (
    <div data-testid="send-via" className="space-y-2">
      {businessSend}
      {phone && phoneKind === 'mobile' && optedOut && <p className="text-[15px] text-dim" data-testid="send-via-optout">This customer asked not to get texts</p>}
      <div className="grid grid-cols-2 gap-2">
        {links.map((l) => (
          <a key={l.via} href={l.href} target={l.via === 'whatsapp' ? '_blank' : undefined} rel="noreferrer" onClick={() => used(l.via)} data-testid={`send-via-${l.via}`}
            className="flex min-h-12 items-center justify-center rounded-[12px] border-2 border-van bg-white px-2 text-center text-base font-bold text-van">{LABEL[l.via]}</a>
        ))}
        {(phone || email) && (
          <button type="button" onClick={copy} data-testid="send-via-copy" className="flex min-h-12 items-center justify-center rounded-[12px] border-2 border-steel bg-white px-2 text-base font-bold">{copied ? 'Copied ✓' : 'Copy message'}</button>
        )}
      </div>
      {links.some((l) => l.via !== 'call') && <p className="text-sm text-dim">Sends from your own phone – replies come to you, not the inbox.</p>}
    </div>
  );
}
