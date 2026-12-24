import { describe, expect, it } from 'vitest';
import { cleanRef, cleanStops, cleanTitle, readList, tidyAddress } from '@/domain/list-reader';

/** ref | address | slot [| job type] for each stop. */
const short = (text: string) => readList(text).stops.map((s) => [s.ref ?? '-', s.address, s.slot, ...(s.jobType ? [s.jobType] : [])].join(' | '));
const codes = (text: string) => readList(text).stops.map((s) => s.reasons.map((r) => r.code).join('+'));

const THREE = ['JB10023 | 12 Example Road, SW17 0AA | am', 'JB10024 | 14 Sample Street, SW17 0AB | pm', 'JB10025 | Flat 3, 9 Test Lane, SW17 0AD | am'];

/** Made-up lists in the shapes a contractor's office might send. All names, numbers and jobs are invented. */
const SHAPES: Record<string, [string, string[]]> = {
  'one per line, commas': ['JB10023, 12 Example Road, SW17 0AA, AM\nJB10024, 14 Sample Street, SW17 0AB, PM\nJB10025, Flat 3, 9 Test Lane, SW17 0AD, AM', THREE],
  'one per line, no commas': ['JB10023 12 Example Road SW17 0AA AM\nJB10024 14 Sample Street SW17 0AB PM\n40211 9 Test Lane SW17 0AD AM', ['JB10023 | 12 Example Road SW17 0AA | am', 'JB10024 | 14 Sample Street SW17 0AB | pm', '40211 | 9 Test Lane SW17 0AD | am']],
  'blocks split by blank lines, with names and phones': [
    'JB10023\nMrs Jane Sample\n12 Example Road\nSW17 0AA\n07700 900123\nAM\n\nJB10024\nMr K Owusu\n14 Sample Street\nSW17 0AB\n07700 900124\nPM\n\nJB10025\nDr Test\nFlat 3, 9 Test Lane\nSW17 0AD\nTel: 07700 900125\nAM', THREE],
  'blocks with no blank lines, split by job number': ['JB10023\n12 Example Road\nSW17 0AA\nAM\nJB10024\n14 Sample Street\nSW17 0AB\nPM\nJB10025\nFlat 3\n9 Test Lane\nSW17 0AD\nAM', THREE],
  'blocks with no blank lines or job numbers, split by postcode': ['12 Example Road\nBalham\nSW17 0AA\nAM\n14 Sample Street\nBalham\nSW17 0AB\nPM', ['- | 12 Example Road, Balham, SW17 0AA | am', '- | 14 Sample Street, Balham, SW17 0AB | pm']],
  'job number last in each block': ['12 Example Road\nSW17 0AA\nAM\nRef: JB10023\n14 Sample Street\nSW17 0AB\nPM\nRef: JB10024', THREE.slice(0, 2)],
  'every line double spaced': ['JB10023\n\n12 Example Road\n\nSW17 0AA\n\nJB10024\n\n14 Sample Street\n\nSW17 0AB', ['JB10023 | 12 Example Road, SW17 0AA | any', 'JB10024 | 14 Sample Street, SW17 0AB | any']],
  'numbered': ['1. 12 Example Road SW17 0AA am\n2. 14 Sample Street SW17 0AB pm\n3) Flat 3, 9 Test Lane, SW17 0AD am', ['- | 12 Example Road SW17 0AA | am', '- | 14 Sample Street SW17 0AB | pm', '- | Flat 3, 9 Test Lane, SW17 0AD | am']],
  'numbered over several lines': ['1)\n12 Example Road\nSW17 0AA\n9-1\n2)\n14 Sample Street\nSW17 0AB\n1-6', ['- | 12 Example Road, SW17 0AA | am', '- | 14 Sample Street, SW17 0AB | pm']],
  'numbered with a dash or nothing': ['1 - 12 Example Road, SW17 0AA\n2 - 14 Sample Street, SW17 0AB', ['- | 12 Example Road, SW17 0AA | any', '- | 14 Sample Street, SW17 0AB | any']],
  'bullets': ['• 12 Example Road, SW17 0AA – AM\n• 14 Sample Street, SW17 0AB – PM\n- 9 Test Lane SW17 0AD (AM)', ['- | 12 Example Road, SW17 0AA | am', '- | 14 Sample Street, SW17 0AB | pm', '- | 9 Test Lane SW17 0AD | am']],
  'AM and PM headings': ['Morning Gary, jobs for tomorrow:\n\nAM\n12 Example Road SW17 0AA\n9 Test Lane SW17 0AD\n\nPM\n14 Sample Street SW17 0AB\n\nThanks\nSam', ['- | 12 Example Road SW17 0AA | am', '- | 9 Test Lane SW17 0AD | am', '- | 14 Sample Street SW17 0AB | pm']],
  'wordy headings, no gaps': ['*Morning jobs (9-1)*\n12 Example Road SW17 0AA\n9 Test Lane SW17 0AD\n*Afternoon jobs x 1:*\n14 Sample Street SW17 0AB', ['- | 12 Example Road SW17 0AA | am', '- | 9 Test Lane SW17 0AD | am', '- | 14 Sample Street SW17 0AB | pm']],
  'headings over multi-line blocks': ['AM:\n\nJB10023\n12 Example Road\nSW17 0AA\n\nJB10025\nFlat 3\n9 Test Lane\nSW17 0AD\n\nPM:\n\nJB10024\n14 Sample Street\nSW17 0AB', [THREE[0], THREE[2], THREE[1]]],
  'WhatsApp, iPhone copy': ['[23/12/2026, 17:42:10] Meridian Office: Hi Gary, tomorrow’s list\n[23/12/2026, 17:42:31] Meridian Office: JB10023 12 Example Road SW17 0AA AM\n[23/12/2026, 17:43:02] Meridian Office: JB10024 14 Sample Street SW17 0AB PM\n[23/12/2026, 17:44:00] Gary: Cheers', ['JB10023 | 12 Example Road SW17 0AA | am', 'JB10024 | 14 Sample Street SW17 0AB | pm']],
  'WhatsApp, Android export': ['23/12/2026, 17:42 - Meridian Office: Jobs for tomorrow\n12 Example Road, SW17 0AA AM\nMrs Sample 07700 900123\n14 Sample Street, SW17 0AB PM\n23/12/2026, 17:50 - Meridian Office: <Media omitted>', ['- | 12 Example Road, SW17 0AA | am', '- | 14 Sample Street, SW17 0AB | pm']],
  'email with headers and a signature': ['From: Dispatch <dispatch@example.com>\nSent: 23 December 2026 17:42\nTo: gary@example.com\nSubject: Jobs 24/12/2026\n\nHi Gary,\n\nPlease see your jobs below.\n\nJB10023 - 12 Example Road - SW17 0AA - AM - LGSR\nJB10024 - 14 Sample Street - SW17 0AB - PM - Repair\n\nKind regards,\n\nAlex Sample\nMeridian Heating\n020 7946 0999', ['JB10023 | 12 Example Road, SW17 0AA | am | lgsr', 'JB10024 | 14 Sample Street, SW17 0AB | pm | repair']],
  'labelled fields': ['Job No: JB10023\nTenant: Jane Sample\nAddress: 12 Example Road, Balham\nPostcode: SW17 0AA\nTel: 07700 900123\nTime: 9:00 - 13:00\nJob type: Gas safety check\n\nJob No: JB10024\nTenant: Bob Test\nAddress: 14 Sample Street, Balham\nPostcode: SW17 0AB\nTel: 07700 900124\nTime: 13:00 - 18:00\nJob type: Repair', ['JB10023 | 12 Example Road, Balham, SW17 0AA | am | lgsr', 'JB10024 | 14 Sample Street, Balham, SW17 0AB | pm | repair']],
  'name first, one line': ['Mrs Jane Sample, 12 Example Road, SW17 0AA, 07700 900123, AM\nBob Test, 14 Sample Street, SW17 0AB, 07700900124, PM\nMr & Mrs O’Test 9 Test Lane SW17 0AD am', ['- | 12 Example Road, SW17 0AA | am', '- | 14 Sample Street, SW17 0AB | pm', '- | 9 Test Lane SW17 0AD | am']],
  'exact times': ['10:30 12 Example Road SW17 0AA\n2pm 14 Sample Street SW17 0AB\n9am-1pm 9 Test Lane SW17 0AD\nbetween 1 and 6, 3 Trial Close, SW17 0AE\n15 Mock Way SW17 0AF 8.30am', ['- | 12 Example Road SW17 0AA | am', '- | 14 Sample Street SW17 0AB | pm', '- | 9 Test Lane SW17 0AD | am', '- | 3 Trial Close, SW17 0AE | pm', '- | 15 Mock Way SW17 0AF | am']],
  'no postcodes, one line each': ['12 Example Road, Balham AM\n14 Sample Street, Balham PM\nFlat 3, 9 Test Lane, Balham AM', ['- | 12 Example Road, Balham | am', '- | 14 Sample Street, Balham | pm', '- | Flat 3, 9 Test Lane, Balham | am']],
  'all on one line': ['JB10023 12 Example Road SW17 0AA AM JB10024 14 Sample Street SW17 0AB PM JB10025 9 Test Lane SW17 0AD AM', ['JB10023 | 12 Example Road SW17 0AA | am', 'JB10024 | 14 Sample Street SW17 0AB | pm', 'JB10025 | 9 Test Lane SW17 0AD | am']],
  'pasted from a spreadsheet, tabs and a header': ['Job No\tTenant\tAddress 1\tTown\tPostcode\tPhone\tSlot\nJB10023\tJane Sample\t12 Example Road\tBalham\tSW17 0AA\t07700 900123\tAM\nJB10024\tBob Test\t14 Sample Street, rear\tBalham\tSW17 0AB\t07700 900124\t1-6', ['JB10023 | 12 Example Road, Balham, SW17 0AA | am', 'JB10024 | 14 Sample Street, rear, Balham, SW17 0AB | pm']],
  'CSV with a resident column and a note above it': ['Jobs for Gary\nResident name,Order ref,Property address,Post code,Appt time\n"Sample, Jane",JB10023,"12 Example Road, Balham",SW17 0AA,09:00-13:00', ['JB10023 | 12 Example Road, Balham, SW17 0AA | am']],
  'postcode first': ['SW17 0AA 12 Example Road AM\nSW17 0AB, 14 Sample Street, PM', ['- | SW17 0AA, 12 Example Road | am', '- | SW17 0AB, 14 Sample Street | pm']],
  'untidy postcodes, lower case': ['12 example road sw170aa am\n14 sample street sw17 oab pm', ['- | 12 example road SW17 0AA | am', '- | 14 sample street SW17 0AB | pm']],
  'time first in each block': ['9-1\nMrs Sample\n12 Example Road\nSW17 0AA\n\n1-6\nMr Test\n14 Sample Street\nSW17 0AB', ['- | 12 Example Road, SW17 0AA | am', '- | 14 Sample Street, SW17 0AB | pm']],
};

describe('readList: differently shaped lists', () => {
  for (const [name, [text, want]] of Object.entries(SHAPES)) it(name, () => expect(short(text)).toEqual(want));

  it('none of them keep a name, a phone number or an email anywhere', () => {
    for (const [text] of Object.values(SHAPES)) {
      const kept = JSON.stringify(readList(text).stops);
      expect(kept).not.toMatch(/Jane|Bob|Owusu|O.Test|Mrs?\b|Dr\b|Alex|07700|7946|@/);
    }
  });

  it('cleaning what was read again changes nothing (the server does this)', () => {
    for (const [text] of Object.values(SHAPES)) {
      const stops = readList(text).stops;
      expect(cleanStops(stops)).toEqual(stops.map(({ reasons: _r, ...s }) => s));
    }
  });
});

describe('more shapes', () => {
  it.each<[string, string, string[]]>([
    ['"Job 1" over labelled lines', 'Job 1\nAddress: 12 Example Road\nSW17 0AA\nTenant: Mrs Sample\nSlot: AM\nJob 2\nAddress: 14 Sample Street\nSW17 0AB\nTenant: Mr Test\nSlot: PM', ['- | 12 Example Road, SW17 0AA | am', '- | 14 Sample Street, SW17 0AB | pm']],
    ['AM once at the front of a run', 'AM - 12 Example Road SW17 0AA, 14 Sample Street SW17 0AB\nPM - 9 Test Lane SW17 0AD', ['- | 12 Example Road SW17 0AA | am', '- | 14 Sample Street SW17 0AB | am', '- | 9 Test Lane SW17 0AD | pm']],
    ['a PM heading half way down, no gaps', '12 Example Road SW17 0AA AM\n14 Sample Street SW17 0AB AM\nPM\n9 Test Lane SW17 0AD', ['- | 12 Example Road SW17 0AA | am', '- | 14 Sample Street SW17 0AB | am', '- | 9 Test Lane SW17 0AD | pm']],
    ['tapped out on a phone', 'Hi mate 6 for you tomorrow\nam\nsw12 0en 14 midmoor road mrs sample 07700 900123\nsw12 8qx 3 ramsden road jane\npm\nsw4 9er flat 2 5 elms road key safe 4521\nta', ['- | SW12 0EN, 14 midmoor road | am', '- | SW12 8QX, 3 ramsden road | am', '- | SW4 9ER, flat 2 5 elms road | pm']],
    ['time under the job number', 'JB10023\nAM\nJane Sample\n12 Example Road\nBalham\nSW17 0AA\nLGSR\nJB10024\nPM\nBob Test\n14 Sample Street\nTooting\nSW17 0AB\nRepair - leak on boiler', ['JB10023 | 12 Example Road, Balham, SW17 0AA | am | lgsr', 'JB10024 | 14 Sample Street, Tooting, SW17 0AB | pm | repair']],
    ['no postcodes, a named house', '12 Example Road\n14 Example Road\nFlat 2, 16 Example Road\nRose Cottage, Church Lane', ['- | 12 Example Road | any', '- | 14 Example Road | any', '- | Flat 2, 16 Example Road | any', '- | Rose Cottage, Church Lane | any']],
    ['postcode at the top of each job, no gaps', 'SW17 0AA\n12 Example Road\nAM\nSW17 0AB\n14 Sample Street\nPM', ['- | SW17 0AA, 12 Example Road | am', '- | SW17 0AB, 14 Sample Street | pm']],
    ['postcode at the top of each job, with gaps', 'SW17 0AA\n12 Example Road\nAM\n\nSW17 0AB\n14 Sample Street\nPM', ['- | SW17 0AA, 12 Example Road | am', '- | SW17 0AB, 14 Sample Street | pm']],
    ['labels and bars on one line', 'Property: 12 Example Road, Balham, SW17 0AA | Job: LGSR | Slot: AM | Tenant: Jane Sample | Tel: 07700900123\nProperty: 14 Sample Street, Balham, SW17 0AB | Job: Repair | Slot: PM | Tenant: Bob Test | Tel: 07700900124', ['- | 12 Example Road, Balham, SW17 0AA | am | lgsr', '- | 14 Sample Street, Balham, SW17 0AB | pm | repair']],
    ['written as a sentence', 'Gary can you do 12 Example Road SW17 0AA tomorrow morning and 14 Sample Street SW17 0AB in the afternoon please, tenant is Jane Sample 07700 900123', ['- | 12 Example Road SW17 0AA | am', '- | 14 Sample Street SW17 0AB | pm']],
    ['notes on the line', 'AM SLOT\n12 Example Road, Balham, SW17 0AA - LGSR + service (Mrs Sample 07700900123)\n\nPM SLOT\nFlat 3 Dr Johnson House, 9 Test Lane, SW17 0AD - CP12 - gate code 1234\nAny problems call the office on 020 7946 0999', ['- | 12 Example Road, Balham, SW17 0AA | am | service', '- | Flat 3 Dr Johnson House, 9 Test Lane, SW17 0AD | pm | lgsr']],
  ])('%s', (_n, text, want) => expect(short(text)).toEqual(want));

  it('several addresses in one, and more than one day, are pointed out', () => {
    expect(codes('12, 14 and 16 Example Road SW17 0AA AM\n9 Test Lane, SW17 0AD, PM\nFlat 2, 16 Example Road, SW17 0AE, PM')).toEqual(['several', '', '']);
    expect(readList('Monday\n12 Example Road SW17 0AA AM\nTuesday\n14 Sample Street SW17 0AB PM').manyDays).toBe(true);
    expect(readList('Thursday 24th December\n12 Example Road SW17 0AA AM').manyDays).toBe(false);
  });
});

describe('names go, addresses stay', () => {
  it.each([
    ['Flat 3, Dr Johnson House, SW17 0AA', 'Flat 3, Dr Johnson House, SW17 0AA'],
    ["7 St John's Road, SW17 0AA", "7 St John's Road, SW17 0AA"],
    ["St John's Road, SW17 0AA", "St John's Road, SW17 0AA"],
    ['12 Example Dr, Balham, SW17 0AA', '12 Example Dr, Balham, SW17 0AA'],
    ['4 Sir Thomas More Court, SW17 0AA', '4 Sir Thomas More Court, SW17 0AA'],
    ['22 Lady Margaret Road, SW17 0AA', '22 Lady Margaret Road, SW17 0AA'],
    ['5 The Crescent, Crystal Palace, SW17 0AA', '5 The Crescent, Crystal Palace, SW17 0AA'],
    ['The Old Bakery, 3 Church Lane, SW17 0AA', 'The Old Bakery, 3 Church Lane, SW17 0AA'],
    ['Rose Cottage, Church Lane, SW17 0AA', 'Rose Cottage, Church Lane, SW17 0AA'],
    ['12 Morning Lane, SW17 0AA', '12 Morning Lane, SW17 0AA'],
    ['8-12 Kingsway, SW17 0AA', '8-12 Kingsway, SW17 0AA'],
    ['1-6 Example Mansions, SW17 0AA', '1-6 Example Mansions, SW17 0AA'],
    ['3 James Street, SW17 0AA', '3 James Street, SW17 0AA'],
    ['1234 Example Road, SW17 0AA', '1234 Example Road, SW17 0AA'],
    ['12 Example Road, Lee, SW17 0AA', '12 Example Road, Lee, SW17 0AA'],
    ['12 Example Road, Jane Sample, SW17 0AA', '12 Example Road, SW17 0AA'],
    ['12 Example Road Mrs J Sample SW17 0AA', '12 Example Road SW17 0AA'],
    ['12 Example Road SW17 0AA Jane Sample', '12 Example Road SW17 0AA'],
    ['Jane Sample 12 Example Road SW17 0AA', '12 Example Road SW17 0AA'],
    ['Jane Sample Flat 2 40 Example Road SW17 0AA', 'Flat 2 40 Example Road SW17 0AA'],
    ['MRS SAMPLE, FLAT 3, DR JOHNSON HOUSE, SW17 0AA', 'FLAT 3, DR JOHNSON HOUSE, SW17 0AA'],
    ['Miss A. Sample-Test, 12 Example Road, SW17 0AA', '12 Example Road, SW17 0AA'],
    ['Dr Sample, 12 Example Road, SW17 0AA', '12 Example Road, SW17 0AA'],
    ['Contact Bob on 07700 900123, 12 Example Road, SW17 0AA', '12 Example Road, SW17 0AA'],
    ['12 Example Road, SW17 0AA (tenant Jane 07700 900123)', '12 Example Road, SW17 0AA'],
    ['Tenant: Sample, Jane, 12 Example Road, SW17 0AA', '12 Example Road, SW17 0AA'],
    ['Ngozi Adeyemi, 12 Example Road, SW17 0AA', '12 Example Road, SW17 0AA'],
    ['12 Example Road, SW17 0AA, +44 (0)7700 900123, jane@example.com', '12 Example Road, SW17 0AA'],
    ['12 Example Road Kwame Zowusu SW17 0AA', '12 Example Road SW17 0AA'],
    ['12 Example Road Dr Sample SW17 0AA', '12 Example Road SW17 0AA'],
    ['12 Example Road, Zample, SW17 0AA', '12 Example Road, SW17 0AA'],
    ['12 Example Road, Ngozi Zadeyemi', '12 Example Road'],
    ['12 Park Dr Balham SW17 0AA', '12 Park Dr Balham SW17 0AA'],
    ['Jane Sample Rose Cottage, Church Lane, SW17 0AA', 'Rose Cottage, Church Lane, SW17 0AA'],
    ['Address: Rose Cottage, Church Lane, SW17 0AA', 'Rose Cottage, Church Lane, SW17 0AA'],
    ['Hillcrest, SW17 0AA', 'Hillcrest, SW17 0AA'],
  ])('%s', (raw, want) => {
    expect(readList(raw).stops[0]?.address).toBe(want);
    expect(tidyAddress(raw).address).toBe(want);
  });

  it('made-up names in every likely spot never get through, and the address always does', () => {
    const names = ['Jane Zample', 'Kwame Zowusu', 'Oluwaseun Zaderibigbe', 'J. Zample', 'Siobhan O’Zara', 'Xiaoling Zhou'].flatMap((n) => [n, n.toUpperCase(), n.toLowerCase(), `Mrs ${n}`, `Dr ${n}`, `Mr & Mrs ${n}`]);
    const addresses = ['12 Example Road', 'Flat 3, 9 Test Lane', 'Flat 2 Mock House, 40 Trial Street', '7 St John’s Road', 'Flat 3, Dr Johnson House'];
    const shapes: ((n: string, a: string) => string)[] = [
      (n, a) => `${n}, ${a}, SW17 0AA, AM`, (n, a) => `JB10023 ${n} ${a} SW17 0AA AM`, (n, a) => `${a}, ${n}, SW17 0AA, AM`, (n, a) => `${a} ${n} SW17 0AA AM`, (n, a) => `${a} SW17 0AA ${n} AM`, (n, a) => `${a} SW17 0AA (${n}) AM`,
      (n, a) => `JB10023\n${n}\n${a}\nSW17 0AA\nAM`, (n, a) => `${a}\n${n}\nSW17 0AA`, (n, a) => `${a}\nSW17 0AA\n${n}`, (n, a) => `Tenant: ${n}\nAddress: ${a}\nSW17 0AA`, (n, a) => `${n}\n${a}\nAM`, (n, a) => `${a}, ${n}, AM`,
    ];
    const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
    const wrong = shapes.flatMap((f) => names.flatMap((n) => addresses.map((a) => {
      const got = readList(f(n, a)).stops;
      return got.length === 1 && plain(got[0].address).replace('sw170aa', '') === plain(a) ? '' : `${f(n, a)} → ${JSON.stringify(got.map((s) => s.address))}`;
    }))).filter(Boolean);
    expect(wrong).toEqual([]);
  });

  it('a town on several jobs is a place, not a name', () => {
    const { stops } = readList('12 Example Road, Milton Magna, SW17 0AA, AM\n14 Sample Street, Milton Magna, SW17 0AB, PM');
    expect(stops.map((s) => s.address)).toEqual(['12 Example Road, Milton Magna, SW17 0AA', '14 Sample Street, Milton Magna, SW17 0AB']);
    expect(stops.every((s) => !s.reasons.length)).toBe(true);
  });

  it('a job number is only kept if it looks like one', () => {
    expect(cleanRef('JB10023')).toBe('JB10023');
    expect(cleanRef('MR-40211/2')).toBe('MR-40211/2');
    expect(cleanRef('881')).toBe('881');
    expect(cleanRef('Jane Sample')).toBeNull();
    expect(cleanRef('07700 900123')).toBeNull();
    expect(cleanRef('JB10023 Mrs Sample')).toBe('JB10023');
    expect(cleanRef('10023/SAMPLE')).toBe('10023');
    expect(short('JB10023/SAMPLE, 12 Example Road, SW17 0AA')).toEqual(['JB10023 | 12 Example Road, SW17 0AA | any']);
  });

  it('a typed name for the list loses titles and phones too', () => {
    expect(cleanTitle(' Balham meters ')).toBe('Balham meters');
    expect(cleanTitle('Mrs Sample 07700 900123')).toBe('');
  });
});

describe('says why it isn’t sure', () => {
  it('plain reasons on the ones to check, nothing on the rest', () => {
    expect(codes(`12 Example Road, SW17 0AA, AM
14 Sample Street, SW17, AM
9 Test Lane, Balham, PM
3 Trial Close, SW17 0AE
12 Example Rd, SW17 0AA, PM
Hillcrest, 5 Mock Way, SW17 0AF, PM
Church Lane, SW17 0AG, PM
8 Dummy Row, SW17 0AH, AM or PM`)).toEqual(['', 'half_postcode', 'no_postcode', 'no_slot', 'duplicate', 'name', 'no_number', '']);
  });

  it('two postcodes on one job', () => {
    expect(codes('12 Example Road, SW17 0AA / SW17 0AB, AM')).toEqual(['two_postcodes']);
  });

  it('a cancelled job, and several flats in one block, are pointed out', () => {
    expect(codes('12 Example Road SW17 0AA AM CANCELLED\n14 Sample Street\nSW17 0AB\nPM\nNow cancelled\n\nExample House SW17 0AD: flats 1, 4 and 7, AM')).toEqual(['cancelled', 'cancelled', 'several']);
  });

  it('a list with no AM or PM at all isn’t flagged line by line', () => {
    const r = readList('12 Example Road, SW17 0AA\n14 Sample Street, SW17 0AB');
    expect(r.noSlots).toBe(true);
    expect(r.stops.every((s) => !s.reasons.length && s.slot === 'any')).toBe(true);
  });

  it('an address after the sign-off might be the sender’s own', () => {
    expect(codes('12 Example Road SW17 0AA AM\n14 Sample Street SW17 0AB PM\n\nThanks, Alex\nMeridian Heating\nUnit 4, Depot Way, SE1 2AB')).toEqual(['', '', 'no_slot+after_signoff']);
  });

  it('what it left out is listed, but not names; and it knows when the list is for tomorrow', () => {
    const r = readList('Morning Gary, jobs for tomorrow:\n\n12 Example Road\nSW17 0AA\nMrs Jane Sample\nAM\nPlease bring the long ladder\n\nThanks');
    expect(r.stops).toHaveLength(1);
    expect(r.skipped).toEqual(['Morning Gary, jobs for tomorrow:', 'Please bring the long ladder', 'Thanks']);
    expect(r.tomorrow).toBe(true);
  });

  it('nothing that looks like an address → no stops, no crash', () => {
    for (const t of ['', '\n\n', 'Thanks', 'See you at 9', 'https://example.com/x', '07700 900123', 'AM\n\n12345\n', 'Can you do 3 jobs today and 4 services tomorrow?', '%PDF-1.7 \u0000\u0001']) expect(readList(t).stops).toEqual([]);
  });

  it('a very long paste is read quickly', () => {
    const t0 = Date.now();
    readList(Array.from({ length: 80 }, (_, i) => `JB1${String(i).padStart(4, '0')} Mrs Jane Sample ${i + 1} Example Road SW17 0AA 07700 900123 AM`).join(' '));
    readList('a '.repeat(50000));
    readList('Mr a '.repeat(5000));
    expect(Date.now() - t0).toBeLessThan(5000);
  });
});

describe('cleanStops: the server doesn’t trust the browser', () => {
  it('cleans names, phones, odd refs and bad values', () => {
    expect(cleanStops([
      { ref: 'Jane Sample', address: 'Mrs Jane Sample, 12 Example Road, SW17 0AA, 07700 900123', postcode: 'XX1 1XX', slot: 'evil', jobType: 'x', extra: 1 },
      { ref: null, address: '' }, 'nope', null, { address: 5 },
    ])).toEqual([{ ref: null, address: '12 Example Road, SW17 0AA', postcode: 'SW17 0AA', slot: 'any', jobType: null }]);
    expect(cleanStops('x')).toEqual([]);
  });
});
