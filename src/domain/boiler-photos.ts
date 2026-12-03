/** The three photos we ask for before Gary rings back. The kind is kept in the stored file name (…/<kind>-<id>.jpg). */
export const PHOTO_KINDS = ['boiler', 'badge', 'pipework'] as const;
export type PhotoKind = (typeof PHOTO_KINDS)[number];

export const PHOTO_KIND_LABELS: Record<PhotoKind, string> = { boiler: 'Boiler', badge: 'Data badge', pipework: 'Pipework' };

export const PHOTO_KIND_HINTS: Record<PhotoKind, string> = {
  boiler: 'The front of the boiler',
  badge: 'The sticker with the model on it',
  pipework: 'The pipes underneath',
};

export function photoKindFromKey(key: string): PhotoKind | null {
  const file = key.split('/').pop() ?? '';
  const kind = file.split('-')[0];
  return (PHOTO_KINDS as readonly string[]).includes(kind) ? (kind as PhotoKind) : null;
}

export function photoLabel(key: string): string {
  const kind = photoKindFromKey(key);
  return kind ? PHOTO_KIND_LABELS[kind] : 'Photo';
}

/** Boiler jobs: no heat, service/certificate, install, and "other" that mentions a boiler. */
export function isBoilerJob(e: { jobType: string | null; transcript?: string | null; summary?: string | null }): boolean {
  if (e.jobType === 'no_heat' || e.jobType === 'service_cert' || e.jobType === 'install') return true;
  if (e.jobType === 'other') return /\b(boiler|combi)\b/i.test(`${e.transcript ?? ''} ${e.summary ?? ''}`);
  return false;
}
