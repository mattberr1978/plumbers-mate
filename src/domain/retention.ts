import { addDays } from 'date-fns';
import { londonDate } from './time';

/**
 * Route day lists hold addresses in tenants' homes. This many days after the list's day, each stop loses its address,
 * postcode, note and photos (Assumed 90). What's left – job number, job type, status, reason, time and pay – is what
 * the pay records need. Change it here only; docs/runbook.md and the privacy page say what it does.
 */
export const ROUTE_STOP_RETENTION_DAYS = 90;

/** What a cleared stop says instead of its address. Also how we know it has been cleared. */
export const ADDRESS_REMOVED = 'Address removed';

/** Lists for a day before this one (London, YYYY-MM-DD) are cleared. */
export const routeStopCutoff = (now: Date) => londonDate(addDays(now, -ROUTE_STOP_RETENTION_DAYS));
