import { isDemo } from './demo';

/** Links on the front page. The live copy (real engineers) only offers the engineer log-in. */
export function homeLinks(): { intro: string; links: { href: string; label: string }[] } {
  if (!isDemo()) return { intro: 'Never miss a job.', links: [{ href: '/login', label: 'Engineer login' }] };
  return {
    intro: 'Never miss a job. Demo mode.',
    links: [
      { href: '/site/gary-gas', label: 'Gary Gas website' },
      { href: '/login', label: 'Engineer login' },
      { href: '/admin/sim', label: 'Phone simulator (admin)' },
      { href: '/admin/metrics', label: 'Pilot metrics (admin)' },
    ],
  };
}
