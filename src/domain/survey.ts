/**
 * L3 "Surveys and materials lists in": the shape of a works order once read, and the rules-based reading used by the
 * demo (and as the fallback when there is no AI key). Works on any text with the usual labels:
 * `Order no:`, `Address:`, `Tenant:`, `Target date:`, `Priority:`, a `Works:` list and a `Materials:` list.
 */

export type SurveyPriority = 'emergency' | 'urgent' | 'routine';
export const PRIORITY_LABELS: Record<SurveyPriority, string> = { emergency: 'Emergency', urgent: 'Urgent', routine: 'Routine' };
export const isPriority = (v: unknown): v is SurveyPriority => typeof v === 'string' && v in PRIORITY_LABELS;

export interface Material { item: string; qty: number | null; unit: string | null; code: string | null; raw: string }

/** A material on a job: Gary ticks it off once he's got it. */
export interface JobMaterial extends Material { got?: boolean }

export interface ReadSurvey {
  client: string;
  orderRef: string | null;
  /** House number, street and town – without the postcode. */
  address: string;
  postcode: string | null;
  tenantName: string | null;
  tenantPhone: string | null;
  /** YYYY-MM-DD */
  targetDate: string | null;
  priority: SurveyPriority | null;
  works: string[];
  materials: Material[];
}

/** Easy to change: the most text Gary can paste, and the biggest PDF. */
export const MAX_SURVEY_TEXT = 20_000;
export const MAX_SURVEY_PDF_BYTES = 10 * 1024 * 1024;

const UNITS = 'packs?|boxes|box|rolls?|lengths?|metres?|meters?|tubes?|bags?|pairs?|sets?|tins?|bottles?|tubs?';
const POSTCODE = /\b([A-Z]{1,2}\d[A-Z\d]?)\s*(\d[A-Z]{2})\b/i;
const PHONE = /(?:\+44\s?|0)\d(?:[\s-]?\d){8,9}/;

/** '2no' → 2, 'x3' → 3, '1 pack' → 1 pack. Anything else → nothing (the original words are kept by the caller). */
export function parseQty(raw: string): { qty: number | null; unit: string | null } {
  const s = raw.trim().toLowerCase();
  let m = s.match(/^(\d+)\s*(?:no\.?|nr\.?|off|x)?$/) ?? s.match(/^x\s*(\d+)$/);
  if (m) return { qty: Number(m[1]), unit: null };
  m = s.match(new RegExp(`^(\\d+)\\s+(${UNITS})$`));
  if (m) return { qty: Number(m[1]), unit: m[2] };
  return { qty: null, unit: null };
}

const stripBullet = (line: string) => line.replace(/^\s*(?:[-•*·–]|\d+[.)])\s+/, '').trim();

/** One line of a materials list → item, quantity, unit and product code. Null for a blank line or "none". */
export function parseMaterial(line: string): Material | null {
  const raw = stripBullet(line);
  if (!raw || /^(none|n\/a|nil|-)$/i.test(raw)) return null;
  let rest = raw;
  let code: string | null = null;
  const codeM = rest.match(/\s*\((?:code:?\s*)?([A-Z0-9][A-Z0-9\-/.]{2,})\)\s*$/i) ?? rest.match(/\s*[-–,]?\s*code:?\s+([A-Z0-9][A-Z0-9\-/.]{2,})\s*$/i);
  // A code has at least one digit – "(to be confirmed)" is a note, not a code.
  if (codeM && /\d/.test(codeM[1])) { code = codeM[1]; rest = rest.slice(0, codeM.index).trim(); }
  const lead = rest.match(new RegExp(`^(x\\s*\\d+|\\d+\\s*(?:no\\.?|nr\\.?|off)|\\d+\\s+(?:${UNITS})|\\d+)(?:\\s*x)?\\s+(\\S.*)$`, 'i'));
  const trail = rest.match(new RegExp(`^(.+?)\\s*[-–,:]?\\s+(x\\s*\\d+|\\d+\\s*(?:no\\.?|nr\\.?|off|x)|\\d+\\s+(?:${UNITS}))$`, 'i'));
  const tries: [string, string][] = [];
  if (lead) tries.push([lead[1], lead[2]]);
  if (trail) tries.push([trail[2], trail[1]]);
  for (const [q, item] of tries) {
    const { qty, unit } = parseQty(q);
    if (qty !== null) return { item: item.trim(), qty, unit, code, raw };
  }
  return { item: rest, qty: null, unit: null, code, raw };
}

/** The one-line form Gary edits on the review screen: "1 x Grundfos UPS2 pump (UPS2-15-60)". */
export function materialLine(m: Material): string {
  if (m.qty === null) return m.raw;
  const q = m.unit ? `${m.qty} ${m.unit}` : `${m.qty} x`;
  return `${q} ${m.item}${m.code ? ` (${m.code})` : ''}`;
}

/** YYYY-MM-DD from 18/12/2026, 18-12-26, 2026-12-18 or 18 December 2026; null if it isn't a real date. */
export function parseDate(raw: string): string | null {
  const s = raw.trim();
  const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  let y: number, mo: number, d: number;
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  else if ((m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})\b/))) [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3].length === 2 ? `20${m[3]}` : m[3])];
  else if ((m = s.match(/^(?:[a-z]+day,?\s+)?(\d{1,2})(?:st|nd|rd|th)?\s+([a-z]{3})[a-z]*,?\s+(\d{4})/i)) && MONTHS.includes(m[2].toLowerCase())) [d, mo, y] = [Number(m[1]), MONTHS.indexOf(m[2].toLowerCase()) + 1, Number(m[3])];
  else return null;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return dt.toISOString().slice(0, 10);
}

export function parsePriority(raw: string): SurveyPriority | null {
  const s = raw.toLowerCase();
  if (/emergency|\bp1\b|24\s*h/.test(s)) return 'emergency';
  if (/urgent|\bp2\b|[37]\s*days?/.test(s)) return 'urgent';
  if (/routine|\bp3\b|\bp4\b|28\s*days?|planned/.test(s)) return 'routine';
  return null;
}

export const tidyPostcode = (raw: string) => { const m = raw.match(POSTCODE); return m ? `${m[1]} ${m[2]}`.toUpperCase() : null; };

type Field = 'client' | 'order' | 'address' | 'postcode' | 'tenant' | 'tenantPhone' | 'date' | 'priority' | 'works' | 'materials';
const LABELS: [RegExp, Field][] = [
  [/^(?:client|from|agent|managing agent|landlord|housing association)$/i, 'client'],
  [/^(?:order\s*(?:no\.?|number|ref(?:erence)?)|works\s*order(?:\s*(?:no\.?|number))?|po(?:\s*(?:no\.?|number))?|job\s*(?:no\.?|number|ref))$/i, 'order'],
  [/^(?:address|property(?:\s*address)?|site(?:\s*address)?|location)$/i, 'address'],
  [/^postcode$/i, 'postcode'],
  [/^(?:tenant|occupier|resident|tenant name|contact)$/i, 'tenant'],
  [/^(?:tenant\s*(?:phone|tel|telephone|mobile|number)|tel|telephone|phone|mobile|contact\s*(?:number|phone))$/i, 'tenantPhone'],
  [/^(?:target\s*date|complete\s*by|completion\s*date|due(?:\s*date)?|required\s*by|target)$/i, 'date'],
  [/^(?:priority|urgency)$/i, 'priority'],
  [/^(?:works?(?:\s*required)?|defects?|description\s*of\s*works?|jobs?|repairs?)$/i, 'works'],
  [/^(?:materials?(?:\s*list)?|parts(?:\s*list)?|materials?\s*required)$/i, 'materials'],
];
function labelOf(line: string): { field: Field; value: string } | null {
  const m = line.match(/^\s*([A-Za-z][A-Za-z .]{0,30}?)\s*:\s*(.*)$/);
  if (!m) return null;
  const hit = LABELS.find(([re]) => re.test(m[1].trim()));
  return hit ? { field: hit[1], value: m[2].trim() } : null;
}

const ORDER_LINE = (line: string) => labelOf(line)?.field === 'order';

/** Splits a document holding several works orders on its repeated "Order no:" lines. The heading goes with each. */
export function splitOrders(text: string): string[] {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const starts = lines.map((l, i) => (ORDER_LINE(l) ? i : -1)).filter((i) => i >= 0);
  if (starts.length < 2) return text.trim() ? [text] : [];
  const head = lines.slice(0, starts[0]).join('\n');
  return starts.map((s, k) => `${head}\n${lines.slice(s, starts[k + 1] ?? lines.length).join('\n')}`);
}

const COMPANY = /\b(ltd|limited|plc|llp|ha|homes|housing|lettings|estates?|properties|property management|agents?|association|council)\b/i;

function readOne(text: string): ReadSurvey | null {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const got: Partial<Record<Field, string>> = {};
  const works: string[] = [];
  const materials: Material[] = [];
  let list: 'works' | 'materials' | null = null;
  let heading: string | null = null;
  for (const line of lines) {
    if (!line.trim()) continue;
    const lab = labelOf(line);
    if (lab) {
      list = lab.field === 'works' || lab.field === 'materials' ? lab.field : null;
      if (list === 'works' && lab.value) works.push(stripBullet(lab.value));
      if (list === 'materials' && lab.value) { const m = parseMaterial(lab.value); if (m) materials.push(m); }
      if (list) continue;
      if (!got[lab.field]) got[lab.field] = lab.value;
      continue;
    }
    if (list === 'works') { const w = stripBullet(line); if (w && !/^(none|n\/a)$/i.test(w)) works.push(w); continue; }
    if (list === 'materials') {
      // A sentence after the list ("Please quote the order number…") ends it.
      if (!/^\s*(?:[-•*·–]|\d+[.)])\s+/.test(line) && /[.!?]$/.test(line.trim()) && line.trim().split(/\s+/).length > 5) { list = null; continue; }
      const m = parseMaterial(line); if (m) materials.push(m); continue;
    }
    heading ??= line.trim();
  }
  if (!got.order && !got.address && !works.length && !materials.length) return null;

  let client = got.client ?? '';
  if (!client && heading) {
    const firstPart = heading.split(/\s+[–—-]\s+/)[0].trim();
    if (COMPANY.test(firstPart)) client = firstPart;
  }

  let address = got.address ?? '';
  let postcode = got.postcode ? tidyPostcode(got.postcode) : null;
  const pcInAddress = address.match(POSTCODE);
  if (pcInAddress) {
    postcode ??= tidyPostcode(pcInAddress[0]);
    address = address.replace(pcInAddress[0], '');
  }
  address = address.replace(/[\s,]+$/, '').replace(/\s{2,}/g, ' ').trim();

  let tenantName: string | null = null;
  let tenantPhone: string | null = null;
  if (got.tenant) {
    const ph = got.tenant.match(PHONE);
    if (ph) tenantPhone = ph[0].trim();
    tenantName = got.tenant.replace(PHONE, '').replace(/[\s,;–-]+$/, '').trim() || null;
  }
  if (!tenantPhone && got.tenantPhone) tenantPhone = got.tenantPhone.match(PHONE)?.[0].trim() ?? null;

  return {
    client,
    orderRef: got.order?.split(/\s+/)[0] || null,
    address,
    postcode,
    tenantName,
    tenantPhone,
    targetDate: got.date ? parseDate(got.date) : null,
    priority: got.priority ? parsePriority(got.priority) : null,
    works,
    materials,
  };
}

/** Every works order found in the text (one per "Order no:"), read with the labels above. */
export function readSurveyText(text: string): ReadSurvey[] {
  if (!text?.trim()) return [];
  return splitOrders(text.slice(0, MAX_SURVEY_TEXT)).map(readOne).filter((o): o is ReadSurvey => !!o);
}

/** A blank order for Gary to fill in by hand (nothing could be read). */
export const emptySurvey = (): ReadSurvey => ({ client: '', orderRef: null, address: '', postcode: null, tenantName: null, tenantPhone: null, targetDate: null, priority: null, works: [], materials: [] });

/** Merchant copy (exact wording from the plan). Never includes the tenant. */
export function partsList(p: { ref: string | null; street: string | null; postcode: string | null; materials: Material[]; firstName: string; business: string }): string {
  const where = [p.street, p.postcode].filter(Boolean).join(', ');
  return `Parts for ${p.ref ?? 'the job'}${where ? ` – ${where}` : ''}:\n${p.materials.map(materialLine).join('\n')}\nThanks, ${p.firstName} (${p.business})`;
}
