import { directionsLink } from '@/domain/phone-apps';
import type { MapPin } from '@/components/inbox/round-map';
import { RoundMapLazy } from '@/components/inbox/round-map-lazy';
import { MapFold } from '@/components/inbox/map-fold';
import { BusyButton } from '@/components/inbox/busy-button';
import { FoldRow, Group, Row, secondaryBtn } from '@/components/ui/grouped';
import { NO_ACCESS_REASONS, type RunStop, type RunView } from '@/server/route-day';
import { markStopAction } from '../actions';

/** Pieces of the run screen used by both versions of it (feature dayTally on and off). */
export const COLOUR = { am: '#2b63c6', pm: '#1f7a4a', any: '#1f2d36', done: '#9aa5ab', no_access: '#c62f25', here: '#c2410c' };
const SLOT_BADGE = { am: 'bg-cold-soft text-cold-ink', pm: 'bg-[#e6f3ec] text-go', any: 'bg-enamel text-dim' } as const;
export const SLOT_WORD = { am: 'AM', pm: 'PM', any: 'Any' } as const;

export function Slot({ s }: { s: RunStop }) {
  return <span className={`rounded px-1.5 py-0.5 text-[13px] font-bold ${SLOT_BADGE[s.slot]}`}>{SLOT_WORD[s.slot]}</span>;
}

/** `once`: greys out while it saves, so a double tap can't land twice. */
export function Mark({ s, status, label, className, once }: { s: RunStop; status: 'done' | 'no_access' | 'later' | 'todo'; label: string; className: string; once?: boolean }) {
  return (
    <form action={markStopAction.bind(null, s.id)} className="contents">
      <input type="hidden" name="status" value={status} />
      {once ? <BusyButton className={className} busyText="Saving…">{label}</BusyButton> : <button className={className}>{label}</button>}
    </form>
  );
}

export const until = (mins: number) => (mins >= 60 ? `${Math.floor(mins / 60)}h ${mins % 60 ? `${mins % 60}m` : ''}`.trim() : `${mins} min`);

export const directions = (s: RunStop) => directionsLink(s.address);

export function RunMap({ v }: { v: RunView }) {
  const { next } = v;
  const pins: MapPin[] = [
    ...(v.here ? [{ point: v.here, label: '●', color: COLOUR.here, title: 'You are here' }] : []),
    ...v.done.filter((s) => s.point).map((s) => ({ point: s.point!, label: s.status === 'done' ? '✓' : '✕', color: COLOUR[s.status as 'done' | 'no_access'], title: `${s.address} – ${s.status === 'done' ? 'done' : 'no access'}` })),
    ...v.order.filter((s) => s.point).map((s) => ({ point: s.point!, label: String(s.n), color: s.id === next?.id ? '#e0a526' : COLOUR[s.slot], title: `${s.n}. ${s.address} (${SLOT_WORD[s.slot]})`, targetId: `stop-${s.id}` })),
  ];
  if (pins.length <= 1) return null;
  return (
    <MapFold>
      <RoundMapLazy pins={pins} line={v.line} height="40dvh" testId="route-map" />
      <p className="px-4 py-2 text-[13px] text-dim">
        <span style={{ color: COLOUR.am }}>●</span> AM 9–1 · <span style={{ color: COLOUR.pm }}>●</span> PM 1–6 · <span style={{ color: '#c8952a' }}>●</span> next · ✓ done · <span style={{ color: COLOUR.no_access }}>✕</span> no access. {v.estimated ? 'Drive times are estimates – straight line, no road data.' : 'Road times from OpenRouteService, with London traffic added.'}
      </p>
    </MapFold>
  );
}

export function RunResults({ v }: { v: RunView }) {
  return (
    <Group>
      <FoldRow testId="route-results" title="Results" sub={`${v.done.length} finished · download to send back`}>
        {v.done.length > 0 && (
          <ul data-testid="route-done" className="divide-y divide-steel/70">
            {v.done.map((s) => (
              <li key={s.id}>
                <Row href={`/inbox/route/${v.day.id}/stop/${s.id}`} lead={<span className={s.status === 'done' ? 'text-go' : 'text-alarm'}>{s.status === 'done' ? '✓' : '✕'}</span>}
                  title={s.address.split(',')[0]} value={`${s.status === 'no_access' ? NO_ACCESS_REASONS.find(([k]) => k === s.reason)?.[1] : 'Done'}${s.photoKeys.length ? ` · ${s.photoKeys.length} 📷` : ''}`} />
              </li>
            ))}
          </ul>
        )}
        <div className="p-4">
          <a href={`/inbox/route/${v.day.id}/export`} className={secondaryBtn} data-testid="route-export">Download results (CSV)</a>
        </div>
      </FoldRow>
    </Group>
  );
}
