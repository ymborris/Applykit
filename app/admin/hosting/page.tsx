import type { Metadata } from 'next';
import { ToolShell } from '@/components/tool-shell';

export const metadata: Metadata = { title: 'Hosting Dashboard' };

export default function AdminHostingPage() {
  return <ToolShell eyebrow="ADMIN" title="Hosting credit dashboard" description="Planning values only — Netlify actuals and admin authentication are not connected in this local build."><div className="card"><div className="notice notice-warning"><strong>Not a live Netlify dashboard</strong><p className="small">No Netlify credentials, team actuals, reset date, or per-site usage are available here. Do not treat the planning values below as measured usage.</p></div><div className="stat-grid"><div className="stat"><span>Team pool</span><strong>300 / month</strong></div><div className="stat"><span>Shared reserve</span><strong>30 credits</strong></div><div className="stat"><span>ApplyKit slice</span><strong>100 credits</strong></div></div><p className="small muted">Production deploy: 15 credits · bandwidth: 20 credits/GB · requests: 2/10,000 · compute: 10/GB-hour. The full rules are in docs/BUILD_SPEC.md.</p></div></ToolShell>;
}
