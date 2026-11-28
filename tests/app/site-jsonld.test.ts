import { describe, it, expect } from 'vitest';
import { buildLocalBusinessJsonLd } from '@/server/site';
import type { Engineer } from '@/db/schema';
import { DEFAULT_SETTINGS } from '@/domain/types';

const eng = {
  id: 'x', slug: 'gary-gas', businessName: 'Gary Gas', gasSafeNumber: '000000', businessNumber: '+447700900100', mobileNumber: '+447700900200',
  basePostcode: 'SE12 8AA', domain: 'garygas.co.uk', settings: DEFAULT_SETTINGS,
  branding: { ownerFirstName: 'Gary', areas: ['Lee', 'Lewisham'], reviews: [] }, lastSeenAt: null, createdAt: new Date(),
} satisfies Engineer;

describe('LocalBusiness structured data', () => {
  it('describes the engineer as a Plumber with the business number and areas', () => {
    const ld = buildLocalBusinessJsonLd(eng, 'https://garygas.co.uk');
    expect(ld).toMatchObject({ '@context': 'https://schema.org', '@type': 'Plumber', name: 'Gary Gas', telephone: '+447700900100', url: 'https://garygas.co.uk' });
    expect(ld.areaServed).toEqual([{ '@type': 'Place', name: 'Lee' }, { '@type': 'Place', name: 'Lewisham' }]);
  });
});
