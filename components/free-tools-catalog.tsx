import Link from 'next/link';
import { Icon } from '@/components/icons';
import { FREE_TOOL_GROUPS } from '@/src/lib/free-tools';

export function FreeToolsCatalog({ compact = false }: { compact?: boolean }) {
  return <div className={`free-tools-catalog ${compact ? 'free-tools-catalog-compact' : ''}`}>
    <div className="free-tools-heading">
      <div><span className="eyebrow">FREE TOOLS</span><h2>Everything you need, in one place</h2></div>
      <p>Browser-local utilities are free to use. Paid exports are authorized separately, never hidden in this directory.</p>
    </div>
    <div className="free-tool-groups">
      {FREE_TOOL_GROUPS.map((group) => <section className="card free-tool-group" key={group.id} aria-labelledby={`free-tools-${group.id}`}>
        <div className="free-tool-group-heading">
          <span className="tool-icon"><Icon name={group.icon} /></span>
          <div><span className="eyebrow">FREE TOOLS</span><h3 id={`free-tools-${group.id}`}>{group.title}</h3></div>
        </div>
        <p className="small">{group.description}</p>
        <div className="free-tool-links">
          {group.tools.map((tool) => <Link className="free-tool-link" href={tool.href} key={tool.href}>
            <span className="free-tool-link-icon"><Icon name={tool.icon} /></span>
            <span><strong>{tool.label}</strong><small>{tool.description}</small></span>
            <Icon name="arrow" className="free-tool-link-arrow" />
          </Link>)}
        </div>
      </section>)}
    </div>
  </div>;
}
