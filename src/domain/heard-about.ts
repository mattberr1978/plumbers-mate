/** "How did you hear about us?" answers on the website form. Easy to change: edit this list. */
export const HEARD_ABOUT = [
  { value: 'google', label: 'Google' },
  { value: 'recommendation', label: 'Recommendation' },
  { value: 'van', label: 'Saw the van' },
  { value: 'social', label: 'Facebook / Nextdoor' },
  { value: 'other', label: 'Other' },
] as const;

export type HeardAbout = (typeof HEARD_ABOUT)[number]['value'];
export const HEARD_ABOUT_VALUES = HEARD_ABOUT.map((h) => h.value) as HeardAbout[];
export const HEARD_ABOUT_LABELS = Object.fromEntries(HEARD_ABOUT.map((h) => [h.value, h.label])) as Record<HeardAbout, string>;
