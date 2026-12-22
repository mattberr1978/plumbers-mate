import Link from 'next/link';

/**
 * Run 9 building blocks for the calm, iOS-settings look (docs/design/app-style.md). Use these instead of hand-rolled
 * cards so every screen lines up: 16px side margins, inset white groups with hairline dividers, 44px+ rows, one ›.
 */

/** A titled group: small grey caps heading, an inset white rounded block of rows, an optional grey footnote. */
export function Group({ title, footer, testId, children, action }: { title?: string; footer?: React.ReactNode; testId?: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <section className="mx-4 mt-6 first:mt-4" data-testid={testId}>
      {(title || action) && (
        <div className="flex items-baseline justify-between px-4 pb-1.5">
          {title && <h2 className="text-[13px] font-semibold tracking-[0.04em] text-dim uppercase">{title}</h2>}
          {action}
        </div>
      )}
      <div className="divide-y divide-hairline overflow-hidden rounded-[12px] bg-white">{children}</div>
      {footer && <p className="px-4 pt-1.5 text-[13px] leading-snug text-dim">{footer}</p>}
    </section>
  );
}

type RowBits = { title: React.ReactNode; sub?: React.ReactNode; value?: React.ReactNode; lead?: React.ReactNode; testId?: string; tone?: 'normal' | 'alarm' | 'go' };

function RowBody({ title, sub, value, lead, tone = 'normal', chevron }: RowBits & { chevron: boolean }) {
  const ink = tone === 'alarm' ? 'text-alarm' : tone === 'go' ? 'text-go' : 'text-van';
  return (
    <>
      {lead && <span aria-hidden className="flex shrink-0 items-center">{lead}</span>}
      <span className="min-w-0 flex-1">
        <span className={`block truncate text-[17px] leading-snug font-semibold ${ink}`}>{title}</span>
        {sub && <span className="block truncate text-[15px] leading-snug text-dim">{sub}</span>}
      </span>
      {value !== undefined && <span className="shrink-0 text-[15px] text-dim">{value}</span>}
      {chevron && <span aria-hidden className="shrink-0 text-[20px] leading-none text-steel">›</span>}
    </>
  );
}

const rowCls = 'flex min-h-[52px] w-full items-center gap-3 px-4 py-2.5 text-left active:bg-enamel';

/** A row that goes somewhere: title, optional grey second line, optional value on the right, then ›. */
export function Row({ href, ...bits }: RowBits & { href: string }) {
  return <Link href={href} className={rowCls} data-testid={bits.testId}><RowBody {...bits} chevron /></Link>;
}

/** A row with no link (a fact, or one holding its own control on the right as `value`). */
export function StaticRow(bits: RowBits) {
  return <div className={rowCls} data-testid={bits.testId}><RowBody {...bits} chevron={false} /></div>;
}

/** A row that opens in place: rarely used things live here instead of being deleted. The › turns as it opens. */
export function FoldRow({ children, open, count, ...bits }: RowBits & { children: React.ReactNode; open?: boolean; count?: number }) {
  return (
    <details className="group" data-testid={bits.testId} open={open}>
      <summary className={`${rowCls} cursor-pointer list-none [&::-webkit-details-marker]:hidden`}>
        <RowBody {...bits} value={count !== undefined ? <span className="rounded-full bg-enamel px-2 py-0.5 font-semibold text-van">{count}</span> : bits.value} chevron={false} />
        <span aria-hidden className="shrink-0 text-[20px] leading-none text-steel transition-transform group-open:rotate-90">›</span>
      </summary>
      <div className="border-t border-hairline">{children}</div>
    </details>
  );
}

/** The one main thing to do on a screen: full width, 52px, filled. Use once per screen at most. */
export const primaryBtn = 'flex min-h-[52px] w-full items-center justify-center rounded-[12px] bg-van px-4 text-[17px] font-semibold text-white active:opacity-80 disabled:opacity-50';
/** A second choice next to or under the main one: tinted, same size. */
export const secondaryBtn = 'flex min-h-[52px] w-full items-center justify-center rounded-[12px] bg-enamel px-4 text-[17px] font-semibold text-van active:opacity-80';
/** A quiet text action ("Change", "Show all"): coloured text, 44px tall hit area. */
export const plainBtn = 'inline-flex min-h-11 items-center px-1 text-[17px] font-semibold text-cold-ink';
