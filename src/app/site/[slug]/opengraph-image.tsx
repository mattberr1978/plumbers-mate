import { ImageResponse } from 'next/og';
import { engineerForSite } from '@/server/site-data';

export const dynamic = 'force-dynamic';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';
export const alt = 'Local Gas Safe registered engineer';

/** The picture shown when the website link is shared on WhatsApp or Facebook. */
export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const eng = await engineerForSite((await params).slug);
  const name = eng?.businessName ?? 'Local gas engineer';
  const areas = (eng?.branding.areas ?? []).slice(0, 3).join(' · ');
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'center', padding: 80, background: '#14213d', color: '#fbf8f3' }}>
        <div style={{ display: 'flex', fontSize: 26, letterSpacing: 4, color: '#f2b544' }}>GAS SAFE REGISTERED</div>
        <div style={{ display: 'flex', fontSize: 88, fontWeight: 800, marginTop: 24, lineHeight: 1.05 }}>{name}</div>
        <div style={{ display: 'flex', fontSize: 40, marginTop: 28, color: '#c9cfdb' }}>Boilers, servicing and repairs{areas ? ` – ${areas}` : ''}</div>
        <div style={{ display: 'flex', marginTop: 48, fontSize: 32, color: '#fbf8f3', background: '#c2410c', padding: '16px 32px', borderRadius: 14, alignSelf: 'flex-start' }}>Call or text for a quote</div>
      </div>
    ),
    size,
  );
}
