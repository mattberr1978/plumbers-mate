import { describe, it, expect } from 'vitest';
import { buildFaqJsonLd, buildLocalBusinessJsonLd } from '@/server/site';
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

  it('includes the Gas Safe number, opening hours and the outward postcode only (W2)', () => {
    const ld = buildLocalBusinessJsonLd(eng, 'https://garygas.co.uk');
    expect(ld.identifier).toEqual({ '@type': 'PropertyValue', propertyID: 'Gas Safe Register', value: '000000' });
    expect(ld.openingHoursSpecification).toEqual([
      { '@type': 'OpeningHoursSpecification', dayOfWeek: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'], opens: '15:00', closes: '19:00' },
    ]);
    expect(ld.address).toEqual({ '@type': 'PostalAddress', addressLocality: 'Lee', postalCode: 'SE12', addressCountry: 'GB' });
    expect(JSON.stringify(ld)).not.toContain('8AA');
  });
});

describe('FAQ structured data (W2)', () => {
  it('lists each question with its answer', () => {
    const ld = buildFaqJsonLd([{ q: 'How long?', a: 'About an hour.' }]);
    expect(ld).toEqual({
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: [{ '@type': 'Question', name: 'How long?', acceptedAnswer: { '@type': 'Answer', text: 'About an hour.' } }],
    });
  });
});
