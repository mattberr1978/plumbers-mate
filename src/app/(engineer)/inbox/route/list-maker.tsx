'use client';

import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { FoldRow, Group, plainBtn, primaryBtn, secondaryBtn } from '@/components/ui/grouped';
import { dayLabel } from '@/domain/booking';
import { addressReasons, readList, shortStop, tidyAddress, type ListRead, type Reason } from '@/domain/list-reader';
import { JOB_TYPES, type JobType, type Slot } from '@/domain/route-day';
import { outcodeOf } from '@/domain/postcode';
import { planListAction } from './actions';

/**
 * LC: "Paste the message, get the day." Step 1 is one box for the contractor's message, exactly as it came. Step 2 is
 * "Check your list": what was found, anything unsure on top with the fix beside it, then "Plan my day". The message is
 * read here on the phone, so the raw text (with tenants' names in it) is never sent or stored; the server cleans what
 * it gets all over again.
 */
interface Row { id: number; ref: string | null; address: string; slot: Slot; jobType: JobType | null; reasons: Reason[]; unsure: boolean }
interface Found { rows: Row[]; skipped: string[]; notes: string[] }
interface Options { day: string; start: string; contract: string; jobType: string; title: string }
interface Props {
  error?: string; focus: boolean; today: string; tomorrow: string; asked: string | null; afterNoon: boolean; start: string;
  contracts: { id: string; name: string }[]; contract: string; back: { href: string; label: string };
  /** The recent lists, shown under the box. */
  children?: React.ReactNode;
}

const MAX_FILE = 512 * 1024;
const field = 'mt-1 block min-h-12 w-full rounded-[12px] border-2 border-steel bg-white px-3 text-base';
const SLOT_WORDS: [Slot, string][] = [['am', 'AM'], ['pm', 'PM'], ['any', 'Any']];
const slotWord = (s: Slot) => (s === 'any' ? 'Any time' : s.toUpperCase());
const jobs = (n: number) => `${n} ${n === 1 ? 'job' : 'jobs'}`;

function toFound(r: ListRead): Found {
  const notes: string[] = [];
  if (r.manyDays) notes.push('This looks like more than one day. Take out the jobs for the other days.');
  if (r.noSlots) notes.push('The message doesn’t say AM or PM, so they’re all down as any time.');
  if (r.noPostcodes) notes.push('There are no full postcodes, so the map and the order won’t be much help.');
  return { rows: r.stops.map((s, i) => ({ id: i, ref: s.ref, address: s.address, slot: s.slot, jobType: s.jobType, reasons: s.reasons, unsure: s.reasons.length > 0 })), skipped: r.skipped, notes };
}

export default function ListMaker(p: Props) {
  const router = useRouter();
  const box = useRef<HTMLTextAreaElement>(null);
  const [text, setText] = useState('');
  const [msg, setMsg] = useState(p.error ?? '');
  const [found, setFound] = useState<Found | null>(null);
  const [removed, setRemoved] = useState<{ row: Row; at: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [picked, setPicked] = useState(!!p.asked);
  const [opts, setOpts] = useState<Options>({ day: p.asked ?? p.today, start: p.start, contract: p.contract, jobType: 'lgsr', title: '' });

  useEffect(() => { if (p.focus) box.current?.focus(); }, [p.focus]);
  // The phone's own back button goes from the check back to the message, not off the page.
  useEffect(() => {
    const onBack = () => { if (window.location.hash !== '#check') { setFound(null); setRemoved(null); } };
    window.addEventListener('popstate', onBack);
    return () => window.removeEventListener('popstate', onBack);
  }, []);

  function read(value: string) {
    setText(value);
    if (!value.trim()) { setMsg('There’s nothing in the box yet. Copy the message with the addresses in, then tap Paste.'); return; }
    const r = readList(value);
    if (!r.stops.length) {
      setMsg('We couldn’t find any addresses in that. Is it the right message? Each job needs a house number and street, or a postcode. What you pasted is still in the box.');
      return;
    }
    setMsg('');
    setRemoved(null);
    // Sent the night before: "jobs for tomorrow". Pasted in the morning, tomorrow has become today.
    if (r.tomorrow && p.afterNoon && !picked) setOpts((o) => ({ ...o, day: p.tomorrow }));
    setFound(toFound(r));
    window.history.pushState(null, '', `${window.location.pathname}${window.location.search}#check`);
    window.scrollTo(0, 0);
  }

  async function paste() {
    let got: string | null = null;
    try { got = await navigator.clipboard.readText(); } catch { got = null; }
    if (got === null) { box.current?.focus(); setMsg('Your phone wants you to do this bit: press and hold in the box, then tap Paste.'); return; }
    if (!got.trim()) { box.current?.focus(); setMsg('Nothing’s been copied yet. Open the message, press and hold it, tap Copy, then come back and tap Paste.'); return; }
    read(got);
  }

  async function pickFile(input: HTMLInputElement) {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    if (file.size > MAX_FILE) { setMsg('That file is too big. A day’s list should be well under 0.5MB.'); return; }
    const body = await file.text();
    if (/^(%PDF|PK\u0003|\u0089PNG|\uFFFD)/.test(body) || body.includes('\u0000')) {
      setMsg(`We can’t read “${file.name}”. It needs to be a CSV or text file. If it’s a PDF or spreadsheet, open it, copy the addresses and paste them here.`);
      return;
    }
    read(text.trim() ? `${text}\n\n${body}` : body);
  }

  const change = (id: number, patch: Partial<Row>) => setFound((f) => f && { ...f, rows: f.rows.map((r) => (r.id === id ? { ...r, ...patch } : r)) });
  function setSlot(r: Row, slot: Slot) { change(r.id, { slot, reasons: r.reasons.filter((x) => x.code !== 'no_slot' && x.code !== 'both_slots') }); }
  function saveAddress(r: Row, raw: string): string | null {
    const others = found!.rows.filter((x) => x.id !== r.id).map((x) => x.address);
    const { address } = tidyAddress(raw, others);
    if (!address) return 'That needs a house number and street, or a postcode.';
    change(r.id, { address, reasons: [...addressReasons(address), ...r.reasons.filter((x) => x.code === 'no_slot' || x.code === 'both_slots')] });
    return null;
  }
  function remove(r: Row) {
    setRemoved({ row: r, at: found!.rows.findIndex((x) => x.id === r.id) });
    setFound((f) => f && { ...f, rows: f.rows.filter((x) => x.id !== r.id) });
  }
  function undo() {
    if (!removed) return;
    setFound((f) => f && { ...f, rows: [...f.rows.slice(0, removed.at), removed.row, ...f.rows.slice(removed.at)] });
    setRemoved(null);
  }

  async function plan() {
    if (!found || busy) return;
    setBusy(true);
    setMsg('');
    try {
      const got = await planListAction({ ...opts, stops: found.rows.map(({ ref, address, slot, jobType }) => ({ ref, address, slot, jobType })) });
      if ('id' in got) { router.replace(`/inbox/route/${got.id}`); return; }
      setMsg(got.error);
    } catch {
      setMsg('That didn’t save. Check your signal and tap Plan my day again. Your list is still here.');
    }
    setBusy(false);
  }

  const options = <ListOptions p={p} opts={opts} onChange={(patch) => { if (patch.day) setPicked(true); setOpts((o) => ({ ...o, ...patch })); }} />;
  const alert = msg && <p role="alert" className="mx-4 mt-4 rounded-[12px] bg-alarm-soft p-3 text-[17px] font-semibold text-alarm">{msg}</p>;

  if (!found) {
    return (
      <>
        <Head title="Add a list" back={<Link href={p.back.href} className={backCls} aria-label={`Back to ${p.back.label}`}>‹ {p.back.label}</Link>} />
        {alert}
        <div className="mx-4 mt-3">
          <label className="block text-[17px] font-semibold text-van" htmlFor="list-box">Paste today’s list exactly as it came</label>
          <textarea
            ref={box} id="list-box" name="list" rows={9} value={text} onChange={(e) => { setText(e.target.value); setMsg(''); }}
            onPaste={(e) => { const el = e.currentTarget; if (!el.value.trim()) setTimeout(() => read(el.value), 0); }}
            placeholder={'WhatsApp, text or email – the whole message is fine.'}
            className="mt-2 block w-full rounded-[12px] border-2 border-steel bg-white px-4 py-3 text-[17px] leading-snug"
          />
          <div className="mt-3">
            {text.trim()
              ? <button type="button" onClick={() => read(text)} className={primaryBtn} data-testid="check-list">Check my list</button>
              : <button type="button" onClick={paste} className={primaryBtn} data-testid="paste-list">Paste</button>}
          </div>
          <div className="mt-1 flex items-center justify-between">
            <label className={`${plainBtn} cursor-pointer has-focus-visible:outline has-focus-visible:outline-2`}>Use a file instead
              <input type="file" name="file" accept=".csv,.txt,text/csv,text/plain" className="sr-only" onChange={(e) => pickFile(e.currentTarget)} />
            </label>
            {text.trim() && <button type="button" className={plainBtn} onClick={() => { setText(''); setMsg(''); box.current?.focus(); }}>Clear</button>}
          </div>
        </div>
        <Group footer="Tenants’ names and phone numbers are left out. Only addresses and job numbers are saved.">{options}</Group>
        {p.children}
      </>
    );
  }

  const { rows } = found;
  const count = (s: Slot) => rows.filter((r) => r.slot === s).length;
  const unsure = rows.filter((r) => r.unsure);
  const good = rows.filter((r) => !r.unsure);
  const left = unsure.filter((r) => r.reasons.length).length;
  const summary = [jobs(rows.length), ...SLOT_WORDS.filter(([s]) => count(s)).map(([s]) => `${count(s)} ${s === 'any' ? 'any time' : s.toUpperCase()}`)].join(' · ');
  const actions = { setSlot, saveAddress, remove, fine: (r: Row) => change(r.id, { reasons: [] }) };

  return (
    <div className="pb-20" data-testid="check-step">
      <Head title="Check your list" back={<button type="button" onClick={() => window.history.back()} className={backCls}>‹ The message</button>} />
      <p className="px-4 font-cond text-[24px] leading-tight font-bold text-van" data-testid="list-summary">{summary}</p>
      {found.notes.map((n) => <p key={n} className="mx-4 mt-3 rounded-[12px] bg-ochre-soft p-3 text-[15px] text-ochre-ink">{n}</p>)}
      {unsure.length > 0 && (
        <Group title={left ? `${left} to check` : 'All checked ✓'} testId="unsure-jobs">
          {unsure.map((r) => <JobRow key={r.id} r={r} {...actions} />)}
        </Group>
      )}
      <Group testId="good-jobs">
        {good.length > 0 && (
          <FoldRow title={unsure.length ? `${jobs(good.length)} read fine` : `All ${jobs(good.length)} read fine ✓`} tone="go" sub={unsure.length ? undefined : 'Tap to look through them'}>
            <div className="divide-y divide-hairline">{good.map((r) => <JobRow key={r.id} r={r} quiet {...actions} />)}</div>
          </FoldRow>
        )}
        {found.skipped.length > 0 && (
          <FoldRow testId="skipped-lines" title={`${found.skipped.length} ${found.skipped.length === 1 ? 'line' : 'lines'} left out`} sub="Not addresses, so not on your list">
            <ul className="space-y-2 px-4 py-3 text-[15px] text-dim">{found.skipped.map((l, i) => <li key={i} className="break-words">{l}</li>)}</ul>
          </FoldRow>
        )}
        {options}
      </Group>
      <div className="fixed inset-x-0 bottom-[calc(3.5rem+max(env(safe-area-inset-bottom),8px))] z-10 border-t border-hairline bg-enamel/95 backdrop-blur">
        <div className="mx-auto max-w-lg px-4 py-3">
          {msg && <p role="alert" className="mb-3 rounded-[12px] bg-alarm-soft p-3 text-[15px] font-semibold text-alarm">{msg}</p>}
          {removed && (
            <div role="status" className="mb-3 flex items-center justify-between gap-3 rounded-[12px] bg-van py-1 pr-1 pl-4 text-white">
              <span className="min-w-0 truncate font-semibold">Removed {shortStop(removed.row.address)}</span>
              <button type="button" onClick={undo} className="min-h-11 shrink-0 rounded-[10px] px-4 font-bold underline">Undo</button>
            </div>
          )}
          <button type="button" onClick={plan} disabled={busy || !rows.length} aria-busy={busy} className={primaryBtn} data-testid="plan-day">{busy ? 'Planning…' : 'Plan my day'}</button>
        </div>
      </div>
    </div>
  );
}

const backCls = '-ml-1 inline-flex min-h-11 items-center px-1 text-[17px] text-cold-ink';
function Head({ title, back }: { title: string; back: React.ReactNode }) {
  return (
    <header className="px-4 pt-3 pb-1 text-van">
      {back}
      <h1 className="font-cond text-[32px] leading-tight font-bold tracking-[0.01em]">{title}</h1>
    </header>
  );
}

/** One job: what's unsure in plain words, and the fix right there. `quiet` ones show their buttons when tapped. */
function JobRow({ r, quiet = false, setSlot, saveAddress, remove, fine }: { r: Row; quiet?: boolean; setSlot: (r: Row, s: Slot) => void; saveAddress: (r: Row, raw: string) => string | null; remove: (r: Row) => void; fine: (r: Row) => void }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<string | null>(null);
  const [bad, setBad] = useState('');
  const slotOnly = r.reasons.length > 0 && r.reasons.every((x) => x.code === 'no_slot' || x.code === 'both_slots');
  const title = <span className="block text-[17px] leading-snug font-semibold break-words text-van">{r.address.replace(/ (?=\d[A-Z]{2}\b)/, '\u00A0')}</span>;

  if (draft !== null) {
    const save = () => { const e = saveAddress(r, draft); if (e) setBad(e); else { setDraft(null); setBad(''); } };
    return (
      <div className="px-4 py-3" data-testid="job-row">
        <label className="block text-[15px] font-semibold text-van">Address and postcode
          <textarea autoFocus rows={2} value={draft} onChange={(e) => setDraft(e.target.value)} className="mt-1 block w-full rounded-[12px] border-2 border-steel bg-white px-3 py-2 text-[17px]" />
        </label>
        {bad && <p role="alert" className="mt-1 text-[15px] font-semibold text-alarm">{bad}</p>}
        <div className="mt-2 grid grid-cols-2 gap-2">
          <button type="button" onClick={() => { setDraft(null); setBad(''); }} className={secondaryBtn}>Cancel</button>
          <button type="button" onClick={save} className={`${secondaryBtn} bg-van! text-white!`}>Save</button>
        </div>
      </div>
    );
  }

  return (
    <div className="px-4 py-3" data-testid="job-row">
      {quiet ? (
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="-my-1 flex min-h-11 w-full items-center gap-3 text-left">
          <span className="min-w-0 flex-1">{title}</span><span className="shrink-0 text-[15px] text-dim">{slotWord(r.slot)}</span>
        </button>
      ) : (
        <>
          {title}
          {r.reasons.length > 0
            ? <ul className="mt-0.5 text-[15px] font-semibold text-ochre-ink">{r.reasons.map((x) => <li key={x.text}>{x.text}</li>)}</ul>
            : <p className="mt-0.5 text-[15px] font-semibold text-go">Sorted ✓</p>}
        </>
      )}
      {(!quiet || open) && (
        <>
          <div role="group" aria-label="When" className="mt-2 grid grid-cols-3 gap-1 rounded-[12px] bg-enamel p-1">
            {SLOT_WORDS.map(([s, word]) => {
              const on = r.slot === s && !r.reasons.some((x) => x.code === 'no_slot' || x.code === 'both_slots');
              return <button key={s} type="button" aria-pressed={on} onClick={() => setSlot(r, s)} className={`min-h-11 rounded-[10px] text-[17px] font-semibold ${on ? 'bg-van text-white' : 'text-van'}`}>{word}</button>;
            })}
          </div>
          <div className="mt-1 -mb-1 flex items-center gap-5">
            <button type="button" onClick={() => setDraft(r.address)} className={plainBtn}>Edit address</button>
            <button type="button" onClick={() => remove(r)} className={`${plainBtn} text-alarm!`}>Remove</button>
            {r.reasons.length > 0 && !slotOnly && <button type="button" onClick={() => fine(r)} className={`${plainBtn} ml-auto`}>It’s fine</button>}
          </div>
        </>
      )}
    </div>
  );
}

/** Which day, where from and whose list – right most days, so it's one line until he taps it. */
function ListOptions({ p, opts, onChange }: { p: Props; opts: Options; onChange: (patch: Partial<Options>) => void }) {
  const day = opts.day === p.today ? 'Today' : opts.day === p.tomorrow ? 'Tomorrow' : /^\d{4}-\d{2}-\d{2}$/.test(opts.day) ? dayLabel(opts.day) : 'Today';
  const contract = p.contracts.find((c) => c.id === opts.contract)?.name;
  // "Today · from SE12", with who it's for underneath: all three on one line get cut off on a phone.
  const line = [day, opts.start.trim() && `from ${outcodeOf(opts.start)}`].filter(Boolean).join(' · ');
  return (
    <FoldRow testId="list-options" title={line} sub={contract ?? (p.contracts.length ? 'Your own list' : undefined)} value={<span className="font-semibold text-cold-ink">Change</span>}>
      <div className="space-y-4 p-4">
        <div className="grid grid-cols-2 gap-3">
          <label className="block font-semibold">Day<input type="date" name="day" value={opts.day} onChange={(e) => onChange({ day: e.target.value || p.today })} className={field} /></label>
          <label className="block font-semibold">Start from<input name="start" value={opts.start} onChange={(e) => onChange({ start: e.target.value })} autoCapitalize="characters" className={`${field} uppercase`} /></label>
        </div>
        {p.contracts.length > 0 && (
          <div className="grid grid-cols-2 gap-3" data-testid="list-contract">
            <label className="block font-semibold">Contract
              <select name="contract" value={opts.contract} onChange={(e) => onChange({ contract: e.target.value })} className={field}>
                {p.contracts.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                <option value="">None – my own list</option>
              </select>
            </label>
            <label className="block font-semibold">Mostly
              <select name="jobType" value={opts.jobType} onChange={(e) => onChange({ jobType: e.target.value })} className={field}>
                {JOB_TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </label>
          </div>
        )}
        <label className="block font-semibold">Name it <span className="font-normal text-dim">(optional)</span><input name="title" value={opts.title} onChange={(e) => onChange({ title: e.target.value })} placeholder="e.g. Balham meters" className={field} /></label>
      </div>
    </FoldRow>
  );
}
