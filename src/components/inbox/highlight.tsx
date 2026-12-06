import { highlightParts } from '@/domain/customer-search';

/** Text with the words you searched for marked in yellow. */
export function Highlight({ text, q }: { text: string; q?: string | null }) {
  return <>{highlightParts(text, q).map((p, i) => (p.hit ? <mark key={i} className="rounded bg-yellow-200 px-0.5 text-inherit">{p.text}</mark> : <span key={i}>{p.text}</span>))}</>;
}
