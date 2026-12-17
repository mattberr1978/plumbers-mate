import { notFound } from 'next/navigation';
import { getDb } from '@/db/client';
import { APPLIANCE_MAKES, APPLIANCE_TYPES, FLUE_TYPES, SERVICE_LABELS, blankAppliance, blankService, kindOf } from '@/domain/gsr';
import { PickText } from '@/components/pick-text';
import { GasRateCalc } from '@/components/gas-rate-calc';
import { getRecord } from '@/server/certificates';
import { isFeatureOn } from '@/server/features';
import { requireEngineer } from '@/server/session';
import { AppHeader, AppTabs } from '@/components/inbox/tabs';
import { applianceAction } from '../../../actions';
import { Choice, PFN, Text, YN, bigBtn, input } from '../../../fields';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Appliance' };

/** If Inspected = No, hide the remaining checks (the server clears them too). */
const skipChecks = 'form:has(input[name="inspected"][value="no"]:checked) [data-after-inspected]{display:none} form:has(input[name="inspected"][value="no"]:checked) [data-not-inspected]{display:block}';

export default async function AppliancePage({ params, searchParams }: { params: Promise<{ id: string; n: string }>; searchParams: Promise<{ error?: string }> }) {
  const [{ id, n }, { error }] = await Promise.all([params, searchParams]);
  const eng = await requireEngineer();
  if (!isFeatureOn(eng, 'certificates') || !isFeatureOn(eng, 'paperwork')) notFound();
  const found = await getRecord(await getDb(), eng.id, id);
  if (!found || found.doc.status !== 'draft') notFound();
  const idx = n === 'new' ? -1 : Number(n);
  const a = idx >= 0 ? found.record.appliances[idx] : blankAppliance();
  if (!a) notFound();
  const kind = kindOf(found.record);
  const sv = found.record.service ?? blankService();
  const readings = (
    <div className="grid grid-cols-3 gap-2">
      <Text name="co" label="CO ppm" value={a.co} inputMode="decimal" />
      <Text name="co2" label="CO₂ %" value={a.co2} inputMode="decimal" />
      <Text name="ratio" label="Ratio" value={a.ratio} inputMode="decimal" />
    </div>
  );
  const highReadings = (
    <div className="grid grid-cols-3 gap-2">
      <Text name="coHigh" label="CO high (ppm)" value={a.coHigh ?? ''} inputMode="decimal" />
      <Text name="co2High" label="CO₂ high (%)" value={a.co2High ?? ''} inputMode="decimal" />
      <Text name="ratioHigh" label="Ratio high" value={a.ratioHigh ?? ''} inputMode="decimal" />
    </div>
  );
  const count = found.record.appliances.length;
  return (
    <main className="mx-auto min-h-dvh max-w-lg pb-28">
      <AppHeader title={kind === 'service' ? 'The boiler' : idx >= 0 ? `Appliance ${idx + 1}` : `Appliance ${count + 1}`} sub={found.doc.number} back={{ href: `/inbox/certificates/${id}`, label: found.doc.number }} />
      <form action={applianceAction.bind(null, id, n)} className="space-y-3 px-[18px] pt-4">
        {error && <p role="alert" className="font-bold text-alarm">{error}</p>}
        <Text name="location" label="Where is it? (e.g. Kitchen)" value={a.location} />
        <PickText name="type" label="Type" value={a.type} options={APPLIANCE_TYPES} />
        <PickText name="make" label="Make" value={a.make} options={APPLIANCE_MAKES} />
        <Text name="model" label="Model" value={a.model} />
        {kind === 'landlord' && <Choice name="landlordsAppliance" label="Is it the landlord’s appliance?" value={a.landlordsAppliance} options={YN} />}
        {kind !== 'service' && <Choice name="inspected" label="Inspected?" value={a.inspected} options={YN} />}
        {kind !== 'service' && <style>{skipChecks}</style>}
        {kind !== 'service' && <p data-not-inspected className="hidden rounded-[12px] bg-white p-3 font-semibold">Not inspected – the other checks are skipped. Say why in the notes below.</p>}
        <div data-after-inspected className="space-y-3">
        <PickText name="flueType" label="Flue type" value={a.flueType} options={FLUE_TYPES} />
        {kind !== 'service' && (
          <>
            <div className="grid grid-cols-2 gap-3">
              <Text name="pressureMbar" label="Pressure (mbar)" value={a.pressureMbar} inputMode="decimal" />
              <Text name="heatInputKw" label="Heat input (kW)" value={a.heatInputKw} inputMode="decimal" />
            </div>
            <p className="text-sm text-dim">Fill in one of those two.</p>
            <details className="rounded-[12px] bg-white px-3" data-testid="gas-rate-open">
              <summary className="flex min-h-12 cursor-pointer items-center justify-between font-bold">⏱ Work out the gas rate <span className="font-normal text-dim">›</span></summary>
              <GasRateCalc />
            </details>
          </>
        )}
        {kind === 'service' && (
          <>
            {SERVICE_LABELS.map(([k, label]) => <Choice key={k} name={k} label={`${label}?`} value={sv[k]} options={YN} />)}
            <Text name="heatInputKw" label="Gas rate – heat input (kW, optional)" value={a.heatInputKw} inputMode="decimal" />
            <details className="rounded-[12px] bg-white px-3" data-testid="gas-rate-open">
              <summary className="flex min-h-12 cursor-pointer items-center justify-between font-bold">⏱ Work out the gas rate <span className="font-normal text-dim">›</span></summary>
              <GasRateCalc />
            </details>
            <p className="text-sm text-dim">Fill in at least one reading.</p>
          </>
        )}
        {kind === 'service' ? (
          <div className="rounded-[12px] bg-white p-3">
            <p className="font-semibold">Readings</p>
            {readings}
          </div>
        ) : (
          <details className="rounded-[12px] bg-white p-3" open={!!(a.co || a.co2 || a.ratio || a.coHigh || a.co2High || a.ratioHigh)}>
            <summary className="min-h-12 cursor-pointer py-3 font-semibold">Combustion readings (optional)</summary>
            <p className="mt-1 text-sm font-semibold text-dim">Low fire (or your only reading)</p>
            {readings}
            <p className="mt-3 text-sm font-semibold text-dim">High fire</p>
            {highReadings}
          </details>
        )}
        {kind !== 'service' && (
          <>
            <Choice name="safetyDeviceCorrect" label="Safety device operating correctly?" value={a.safetyDeviceCorrect} options={YN} />
            <Choice name="ventilationSatisfactory" label="Ventilation satisfactory?" value={a.ventilationSatisfactory} options={YN} />
            <Choice name="flueVisual" label="Flue visual check" value={a.flueVisual} options={PFN} />
            <Choice name="flueFlow" label="Spillage / flue flow test" value={a.flueFlow} options={PFN} />
            <Choice name="serviced" label="Appliance serviced?" value={a.serviced} options={YN} />
            <Choice name="visualOnly" label="Visual inspection only?" value={a.visualOnly} options={YN} />
          </>
        )}
        <Choice name="safeToUse" label="Safe to use?" value={a.safeToUse} options={YN} />
        </div>
        <label className="block"><span className="font-semibold">Defects and what you did about them</span><textarea name="defects" defaultValue={a.defects} rows={3} className={`${input} py-2`} /></label>
        {kind !== 'service' && <label className="block"><span className="font-semibold">Remedial work done (optional)</span><textarea name="remedial" defaultValue={a.remedial ?? ''} rows={2} className={`${input} py-2`} /></label>}
        <button className={`${bigBtn} bg-van text-white`}>{kind === 'service' ? 'Save the boiler' : 'Save appliance'}</button>
      </form>
      <AppTabs eng={eng} active="paperwork" />
    </main>
  );
}
