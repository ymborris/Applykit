import type { ReactNode } from 'react';
import { Icon, type IconName } from '@/components/icons';
import { ToolBreadcrumb, ToolNavigation } from '@/components/tool-navigation';

export function ToolShell({ eyebrow, title, description, children, icon }: {
  eyebrow?: string;
  title: string;
  description: string;
  children: ReactNode;
  icon?: IconName;
}) {
  return <div className="container page-shell">
    <ToolBreadcrumb title={title} />
    <div className="tool-shell-layout">
      <ToolNavigation />
      <div className="tool-shell-content">
        <div className="page-intro">
          <div className="page-intro-heading">{icon ? <span className="tool-icon page-icon"><Icon name={icon} /></span> : null}<div>{eyebrow ? <span className="eyebrow">{eyebrow}</span> : null}<h1>{title}</h1></div></div>
          <p>{description}</p>
        </div>
        {children}
      </div>
    </div>
  </div>;
}
