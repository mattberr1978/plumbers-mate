import { Check } from 'lucide-react';
import type { Engineer, Enquiry, Property } from '@/db/schema';
import { dayLabel } from '@/domain/booking';
import { PRIORITY_LABELS } from '@/domain/survey';
import { PhoneLink } from '@/components/phone-link';
import { partsListText } from '@/server/surveys';
import { materialGotAction } from '@/app/(engineer)/inbox/surveys/actions';
import { PartsListButton } from './parts-list-button';

/**
 * L3: on a job made from a works order – the client's order number, when it's needed by, the tenant to ring for access,
 * the works, and the materials as a checklist (each tick saves on tap), with the parts list for the merchant.
 */
export function WorksOrder({ eng, e, site }: { eng: Engineer; e: Enquiry; site: Pick<Property, 'tenantName' | 'tenantPhone'> | null }) {
  if (!e.orderRef && !e.works.length && !e.materials.length) return null;
  return (
    <div className="mt-4 rounded-[12px] bg-white px-3.5 py-3" data-testid="works-order">
      <div className="flex flex-wrap items-center gap-2">
        {e.orderRef && <span className="rounded-full bg-van px-3 py-1 text-[15px] font-bold text-white" data-testid="order-chip">Order {e.orderRef}</span>}
        {e.orderPriority && <span className={`rounded-full px-3 py-1 text-[15px] font-bold ${e.orderPriority === 'routine' ? 'bg-steel text-van' : 'bg-alarm-soft text-alarm'}`} data-testid="order-priority">{PRIORITY_LABELS[e.orderPriority]}</span>}
        {e.targetDate && <span className="rounded-full border-2 border-ochre px-3 py-0.5 text-[15px] font-bold text-ochre-ink">Needed by {dayLabel(e.targetDate)}</span>}
      </div>
      {(site?.tenantName || site?.tenantPhone) && (
        <p className="mt-2 text-[15.5px]"><span className="text-dim">Tenant:</span> {site.tenantName}{site.tenantName && site.tenantPhone ? ' · ' : ''}<PhoneLink phone={site.tenantPhone} /></p>
      )}
      {e.works.length > 0 && (
        <>
          <h2 className="mt-3 text-sm font-bold text-dim">Works</h2>
          <ul className="ml-5 list-disc text-[15.5px] leading-[1.45]" data-testid="works-list">{e.works.map((w, i) => <li key={i}>{w}</li>)}</ul>
        </>
      )}
      {e.materials.length > 0 && (
        <>
          <h2 className="mt-3 text-sm font-bold text-dim">Materials <span className="font-normal">– tick when you’ve got them</span></h2>
          <ul className="mt-1 space-y-1.5" data-testid="materials-list">
            {e.materials.map((m, i) => (
              <li key={i}>
                <form action={materialGotAction.bind(null, e.id, i, !m.got)}>
                  <button role="checkbox" aria-checked={!!m.got} className="flex min-h-12 w-full items-center gap-3 rounded-[10px] border-2 border-steel px-3 text-left text-[15.5px]">
                    <span aria-hidden className={`flex size-6 shrink-0 items-center justify-center rounded-[6px] border-2 ${m.got ? 'border-go bg-go text-white' : 'border-steel'}`}>{m.got && <Check className="size-4" />}</span>
                    <span className={m.got ? 'text-dim line-through' : ''}>{m.qty !== null ? <b>{m.qty}{m.unit ? ` ${m.unit}` : ' x'} </b> : null}{m.qty !== null ? m.item : m.raw}{m.code && <span className="text-dim"> ({m.code})</span>}</span>
                  </button>
                </form>
              </li>
            ))}
          </ul>
          <PartsListButton text={partsListText(eng, e)} subject={`Parts for ${e.orderRef ?? 'a job'}`} />
        </>
      )}
    </div>
  );
}
