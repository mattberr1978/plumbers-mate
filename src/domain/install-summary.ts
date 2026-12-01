/**
 * A short, plain-English line from the boiler-quote answers, so a web or photo-link enquiry
 * gets a summary in the inbox even when the customer typed nothing.
 */
export interface InstallAnswersLike {
  propertyType: 'house' | 'flat' | 'bungalow' | 'other';
  bedrooms: number;
  bathrooms: number;
  boilerType: 'combi' | 'system' | 'regular' | 'not_sure';
  boilerLocation: string;
  timescale: 'asap' | 'within_month' | '1_3_months' | 'just_looking';
}

const BOILER: Record<InstallAnswersLike['boilerType'], string> = {
  combi: 'combi now',
  system: 'system boiler now',
  regular: 'regular boiler now',
  not_sure: 'boiler type not sure',
};
const WHEN: Record<InstallAnswersLike['timescale'], string> = {
  asap: 'wants it ASAP',
  within_month: 'within a month',
  '1_3_months': 'in 1–3 months',
  just_looking: 'just looking',
};

/** "3-bed house, 1 bathroom, regular boiler now (airing cupboard), within a month" */
export function installFacts(a: InstallAnswersLike): string {
  const place = a.propertyType === 'other' ? 'property' : a.propertyType;
  const where = a.boilerLocation.trim() ? ` (${a.boilerLocation.trim().toLowerCase()})` : '';
  return `${a.bedrooms}-bed ${place}, ${a.bathrooms} bathroom${a.bathrooms === 1 ? '' : 's'}, ${BOILER[a.boilerType]}${where}, ${WHEN[a.timescale]}`;
}

/** The summary to show: what they said (if anything) plus the key facts from the form. */
export function installSummary(said: string | null | undefined, a: InstallAnswersLike): string {
  const facts = installFacts(a);
  const base = said?.trim().replace(/[.\s]+$/, '');
  if (!base) return `New boiler quote: ${facts}`;
  return base.includes(facts) ? base : `${base} – ${facts}`;
}

/** Regular and system boilers have a hot water cylinder – worth a note if they're after a combi. */
export function installCylinderNote(a: InstallAnswersLike): string | null {
  return a.boilerType === 'regular' || a.boilerType === 'system' ? 'Has a hot water cylinder now – conversion to combi likely' : null;
}
