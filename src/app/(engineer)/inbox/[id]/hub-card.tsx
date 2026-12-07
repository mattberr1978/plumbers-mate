import type { Engineer, Enquiry } from '@/db/schema';
import type { Db } from '@/db/client';
import { isFeatureOn } from '@/server/features';
import { listGuests } from '@/server/guests';
import { listTasks } from '@/server/job-tasks';
import { listViewers, viewerLink } from '@/server/job-viewers';
import { ROLES, ROLE_LABELS } from '@/domain/job-hub';
import CopyToGasApp from './copy-to-gasapp';
import { addTaskAction, inviteViewerAction, removeTaskAction, removeViewerAction, tickTaskAction } from './hub-actions';

const field = 'mt-1 min-h-12 w-full rounded-[12px] border-2 border-steel bg-white px-3 text-base';
const label = 'block text-[15px] font-bold text-dim';

export interface HubSearch { hub?: string; who?: string; why?: string; hubError?: string }

const NOTICES: Record<string, string> = { task: 'Task added.', ticked: 'Updated.', 'task-removed': 'Task removed.', 'viewer-removed': 'Removed – their link no longer works.' };

/** L4: tasks for Gary and the trades, and who can follow progress (landlord, agent, solicitor...). */
export default async function HubCard({ db, eng, e, search }: { db: Db; eng: Engineer; e: Enquiry; search: HubSearch }) {
  const tasksOn = isFeatureOn(eng, 'jobTasks');
  const viewersOn = isFeatureOn(eng, 'jobViewers');
  const [tasks, guests, viewers] = await Promise.all([
    tasksOn ? listTasks(db, eng.id, e.id) : [],
    tasksOn && isFeatureOn(eng, 'jobGuests') ? listGuests(db, eng.id, e.id) : [],
    viewersOn ? listViewers(db, eng.id, e.id) : [],
  ]);
  const nameOf = (gid: string | null) => (gid ? guests.find((g) => g.id === gid)?.name ?? 'Trade' : 'You');
  const notice = search.hub === 'texted' ? `Shared – ${search.who ?? 'they'} got a text with the link.` : search.hub === 'notexted' ? `Shared. ${search.why ?? ''}` : search.hub ? NOTICES[search.hub] : undefined;
  return (
    <section id="hub" className="mt-4 rounded-[12px] bg-white px-3.5 py-3" data-testid="hub-card">
      {notice && <p role="status" className="mb-2 rounded-[10px] bg-go/10 px-3 py-2 font-bold text-go" data-testid="hub-notice">{notice}</p>}
      {search.hubError && <p role="alert" className="mb-2 rounded-[10px] bg-alarm-soft px-3 py-2 font-bold text-alarm">{search.hubError}</p>}

      {tasksOn && (
        <div data-testid="tasks-section">
          <h2 className="text-[19px] font-bold">Tasks</h2>
          {tasks.length === 0 ? <p className="mt-1 text-[15px] text-dim">List what needs doing and who’s doing it.</p> : (
            <ul className="mt-2 space-y-2">
              {tasks.map((t) => (
                <li key={t.id} className="rounded-[12px] border-2 border-steel p-3" data-testid="task-row">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className={`font-bold ${t.doneAt ? 'text-dim line-through' : ''}`}>{t.title}</p>
                      <p className="text-[15px] text-dim">{t.guestId ? nameOf(t.guestId) : t.unassignedFrom ? `Unassigned – ${t.unassignedFrom} was removed` : 'You'}{t.doneAt ? ' · Done ✓' : ''}</p>
                    </div>
                  </div>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <form action={tickTaskAction.bind(null, e.id, t.id, !t.doneAt)}><button className="min-h-12 w-full rounded-[12px] border-2 border-steel font-bold">{t.doneAt ? 'Not done' : 'Tick it off'}</button></form>
                    <form action={removeTaskAction.bind(null, e.id, t.id)}><button className="min-h-12 w-full rounded-[12px] border-2 border-steel font-bold text-alarm">Delete</button></form>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <form action={addTaskAction.bind(null, e.id)} className="mt-3 space-y-2">
            <label className={label}>New task<input name="title" required maxLength={120} autoComplete="off" placeholder="e.g. Cap gas" className={field} /></label>
            <label className={label}>Who’s doing it
              <select name="who" className={field} defaultValue="me">
                <option value="me">Me</option>
                {guests.map((g) => <option key={g.id} value={g.id}>{g.name} ({g.trade})</option>)}
              </select>
            </label>
            <button className="min-h-12 w-full rounded-[12px] bg-van font-bold text-white">Add task</button>
          </form>
        </div>
      )}

      {viewersOn && (
        <div data-testid="viewers-section" className={tasksOn ? 'mt-5 border-t border-steel pt-3' : ''}>
          <h2 className="text-[19px] font-bold">Who can see progress</h2>
          {viewers.length === 0 ? (
            <p className="mt-1 text-[15px] text-dim">A landlord, agent, council, solicitor or estate agent can follow the job on a private page. They can look but not post.</p>
          ) : (
            <ul className="mt-2 space-y-2.5">
              {viewers.map((v) => (
                <li key={v.id} className="rounded-[12px] border-2 border-steel p-3" data-testid="viewer-row">
                  <p className="font-bold">{v.name} <span className="font-normal text-dim">· {ROLE_LABELS[v.role as keyof typeof ROLE_LABELS] ?? v.role}</span></p>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <CopyToGasApp text={viewerLink(v.token)} label="Copy link" app="a text or WhatsApp" />
                    <form action={removeViewerAction.bind(null, e.id, v.id)}><button className="min-h-[52px] w-full rounded-[12px] border-2 border-steel font-bold text-alarm">Remove</button></form>
                  </div>
                </li>
              ))}
            </ul>
          )}
          {viewers.length < 5 && (
            <details className="mt-3" open={!!search.hubError && !tasksOn}>
              <summary className="flex min-h-12 cursor-pointer items-center justify-center rounded-[12px] border-2 border-van font-bold text-van">Share progress with someone</summary>
              <form action={inviteViewerAction.bind(null, e.id)} className="mt-3 space-y-3">
                <fieldset>
                  <legend className={label}>Who are they?</legend>
                  <div className="mt-1 flex flex-wrap gap-2">
                    {ROLES.map((r, i) => (
                      <label key={r} className="relative">
                        <input type="radio" name="role" value={r} defaultChecked={i === 0} className="peer sr-only" />
                        <span className="flex min-h-11 items-center rounded-full border-2 border-steel px-3.5 font-bold peer-checked:border-van peer-checked:bg-van peer-checked:text-white peer-focus-visible:outline-2">{ROLE_LABELS[r]}</span>
                      </label>
                    ))}
                  </div>
                </fieldset>
                <label className={label}>Their name<input name="name" required maxLength={80} autoComplete="off" className={field} /></label>
                <label className={label}>Their mobile<input name="phone" type="tel" inputMode="tel" autoComplete="off" placeholder="07…" className={field} /></label>
                <label className={label}>Or their email<input name="email" type="email" autoComplete="off" className={field} /></label>
                <p className="text-sm text-dim">They see how the job is going and the finished certificates. Landlords, agents and councils also see the tenant’s contact and the photos you shared; prices only if they’re the one paying. Solicitors and estate agents see certificates only.</p>
                <button className="min-h-[52px] w-full rounded-[12px] bg-van text-[17px] font-bold text-white">Share and text them the link</button>
              </form>
            </details>
          )}
        </div>
      )}
    </section>
  );
}
