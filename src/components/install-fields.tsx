import { Camera, Tag, Waypoints } from 'lucide-react';
import { PHOTO_KINDS, PHOTO_KIND_HINTS, PHOTO_KIND_LABELS, type PhotoKind } from '@/domain/boiler-photos';
import type { InstallAnswers } from '@/server/install';

const field = 'mt-1 w-full min-h-12 rounded-sm border border-line bg-paper px-3 py-3 text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-primary';

export default function InstallFields({ defaults }: { defaults?: Partial<InstallAnswers> | null }) {
  const d = defaults ?? {};
  return (
    <div className="space-y-4">
      <label className="block"><span className="font-semibold text-ink">Type of property</span>
        <select name="propertyType" required defaultValue={d.propertyType ?? ''} className={field}>
          <option value="" disabled>Choose…</option>
          <option value="house">House</option><option value="flat">Flat</option><option value="bungalow">Bungalow</option><option value="other">Other</option>
        </select>
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="block"><span className="font-semibold text-ink">Bedrooms</span>
          <input name="bedrooms" type="number" min={1} max={10} required defaultValue={d.bedrooms ?? ''} inputMode="numeric" className={field} />
        </label>
        <label className="block"><span className="font-semibold text-ink">Bathrooms</span>
          <input name="bathrooms" type="number" min={1} max={6} required defaultValue={d.bathrooms ?? ''} inputMode="numeric" className={field} />
        </label>
      </div>
      <label className="block"><span className="font-semibold text-ink">Current boiler</span>
        <select name="boilerType" required defaultValue={d.boilerType ?? ''} className={field}>
          <option value="" disabled>Choose…</option>
          <option value="combi">Combi (no hot water tank)</option><option value="system">System (tank, no loft tanks)</option>
          <option value="regular">Regular (tank and loft tanks)</option><option value="not_sure">Not sure</option>
        </select>
      </label>
      <label className="block"><span className="font-semibold text-ink">Where is the boiler?</span>
        <input name="boilerLocation" maxLength={100} defaultValue={d.boilerLocation ?? ''} placeholder="e.g. kitchen cupboard, loft" className={field} />
      </label>
      <label className="block"><span className="font-semibold text-ink">When do you need it?</span>
        <select name="timescale" required defaultValue={d.timescale ?? ''} className={field}>
          <option value="" disabled>Choose…</option>
          <option value="asap">As soon as possible</option><option value="within_month">Within a month</option>
          <option value="1_3_months">In 1–3 months</option><option value="just_looking">Just getting prices</option>
        </select>
      </label>
    </div>
  );
}

export const PHOTO_SLOTS = ['Your boiler', 'Label on the boiler', 'Flue outside', 'Gas meter', 'Extra photo', 'Extra photo'];

export function PhotoInputs({ remaining }: { remaining: number }) {
  const slots = PHOTO_SLOTS.slice(0, Math.max(0, remaining));
  if (!slots.length) return <p className="text-sm text-slate-600">You’ve sent the maximum of 6 photos – thank you.</p>;
  return (
    <div className="grid grid-cols-2 gap-3">
      {slots.map((label, i) => (
        <label key={i} className="block rounded-sm border border-dashed border-line bg-paper p-3 text-center text-sm text-ink">
          📷 {label}
          <input name="photos" type="file" accept="image/*" capture="environment" className="mt-2 block w-full text-xs" />
        </label>
      ))}
    </div>
  );
}

const KIND_ICON: Record<PhotoKind, typeof Camera> = { boiler: Camera, badge: Tag, pipework: Waypoints };

/** The three labelled photo boxes (boilerPhotos on), each with a picture hint. All optional. */
export function BoilerPhotoInputs({ remaining }: { remaining: number }) {
  if (remaining <= 0) return <p className="text-sm text-slate-600">You’ve sent the maximum of 6 photos – thank you.</p>;
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
      {PHOTO_KINDS.map((kind) => {
        const Icon = KIND_ICON[kind];
        return (
          <label key={kind} className="block rounded-sm border border-dashed border-line bg-paper p-3 text-center text-sm text-ink">
            <Icon aria-hidden className="mx-auto h-8 w-8 text-primary" />
            <span className="mt-1 block font-semibold">{PHOTO_KIND_LABELS[kind]} <span className="font-normal text-slate-500">(optional)</span></span>
            <span className="block text-slate-600">{PHOTO_KIND_HINTS[kind]}</span>
            <input name={`photo_${kind}`} type="file" accept="image/*" capture="environment" className="mt-2 block w-full text-xs" />
          </label>
        );
      })}
    </div>
  );
}

export function answersFromForm(form: FormData) {
  return {
    propertyType: form.get('propertyType'),
    bedrooms: form.get('bedrooms'),
    bathrooms: form.get('bathrooms'),
    boilerType: form.get('boilerType'),
    boilerLocation: form.get('boilerLocation') ?? '',
    timescale: form.get('timescale'),
  };
}
