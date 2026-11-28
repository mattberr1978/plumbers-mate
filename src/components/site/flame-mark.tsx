/** Simple flame logo mark (placeholder until the engineer has their own logo). */
export default function FlameMark({ className = 'size-10' }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" className={className} aria-hidden="true">
      <rect width="40" height="40" rx="10" fill="var(--color-ink)" />
      <path d="M20 7c4.5 6.2 9 10.4 9 16.2a9 9 0 0 1-18 0C11 17.4 15.5 13.2 20 7z" fill="var(--color-primary)" />
      <path d="M20 19.5c2.2 2.9 3.8 4.6 3.8 6.9a3.8 3.8 0 0 1-7.6 0c0-2.3 1.6-4 3.8-6.9z" fill="var(--color-accent)" />
    </svg>
  );
}
