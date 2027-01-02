import Link from 'next/link';

const links = [
  { href: '/cv-maker', label: 'CV Maker' },
  { href: '/cover-letter-maker', label: 'Cover Letter' },
  { href: '/ats-checker', label: 'ATS Keyword Checker' },
  { href: '/application-tracker', label: 'Application Tracker' },
  { href: '/application-bundle', label: 'Application Review' },
];

export function JobSeekersNav() {
  return (
    <nav className="job-seekers-nav" aria-label="Job Seekers Hub tools">
      <strong>Job Seekers Hub</strong>
      <div>{links.map((link) => <Link key={link.href} href={link.href}>{link.label}</Link>)}</div>
    </nav>
  );
}
