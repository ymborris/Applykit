import type { CvDocumentData, CvSection } from '@/lib/cv-document';
import { getCvDocumentData } from '@/lib/cv-document';
import type { Profile } from '@/lib/profile';
import { getCvTemplateDefinition, type CvTemplate, type CvTemplateDefinition } from '@/lib/cv-templates';

function Section({ section, definition }: { section: CvSection; definition: CvTemplateDefinition }) {
  const title = definition.layout === 'europass'
    ? section.id === 'summary' ? 'About me'
      : section.id === 'experience' ? 'Work experience'
      : section.id === 'education' ? 'Education and training'
      : 'Skills and competences'
    : definition.layout === 'statement'
      ? section.id === 'summary' ? 'PERSONAL STATEMENT' : section.title
      : definition.layout === 'competency'
        ? section.id === 'skills' ? 'CORE COMPETENCIES' : section.title
        : section.title;
  const titleClass = `cv-document-section-title${definition.layout === 'minimal' ? ' cv-title-lower' : ''}${definition.layout === 'timeline' ? ' cv-title-bar' : ''}${definition.layout === 'bold' ? ' cv-title-thick' : ''}`;
  return <span className={`cv-document-section cv-document-section-${section.id}`}>
    <span className={titleClass}>{title}</span>
    <span className="cv-document-section-text">{section.text}</span>
  </span>;
}

function Contact({ data, className = '' }: { data: CvDocumentData; className?: string }) {
  if (!data.contact) return null;
  return <span className={`cv-document-contact ${className}`}>{data.contact}</span>;
}

function CompetencyGrid({ data }: { data: CvDocumentData }) {
  const skills = data.sections.find((section) => section.id === 'skills');
  if (!skills) return null;
  const items = skills.text.split(/[\n·,;]+/).map((item) => item.trim()).filter(Boolean);
  if (!items.length) return null;
  return <span className="cv-competencies" aria-hidden={undefined}>
    <span className="cv-document-section-title">CORE COMPETENCIES</span>
    <span className="cv-competency-grid">{items.map((item) => <span className="cv-competency-item" key={item}>{item}</span>)}</span>
  </span>;
}

function EuropassTable({ data, profile }: { data: CvDocumentData; profile: Profile }) {
  const rows: Array<[string, string]> = [
    ['Name', data.name],
    ['Location', profile.location],
    ['Email', profile.email],
    ['Phone', profile.phone],
  ];
  return <span className="cv-eu-table" role="presentation">
    {rows.filter(([, value]) => value && value !== 'Your name').map(([label, value]) => <span className="cv-eu-row" key={label}>
      <span className="cv-eu-label">{label}</span>
      <span className="cv-eu-value">{value}</span>
    </span>)}
  </span>;
}

/**
 * Per-layout semantic renderings of the same profile data, one per template so
 * previews show genuinely distinct documents. Spans keep this component valid
 * inside the template-picker buttons; CSS supplies each layout's structure.
 */
export function CvDocumentPreview({ profile, template, mini = false }: { profile: Profile; template: CvTemplate; mini?: boolean }) {
  const data = getCvDocumentData(profile);
  const definition = getCvTemplateDefinition(template);
  const layout = definition.layout;
  const twoColumn = layout === 'sidebar' || layout === 'compact';
  const sideSections = twoColumn ? data.sections.filter((section) => section.id === 'skills' || section.id === 'education') : [];
  const mainSections = twoColumn ? data.sections.filter((section) => !sideSections.includes(section)) : data.sections;
  const classes = `cv-document template-${template} cv-layout-${layout} cv-region-${definition.region} ${mini ? 'cv-document-mini' : ''}`;

  const header = <span className="cv-document-header">
    <span className="cv-document-name">{data.name}</span>
    {data.headline ? <span className="cv-document-headline">{data.headline}</span> : null}
    {data.secondaryProfession && layout !== 'ats' && layout !== 'competency' ? <span className="cv-document-profession">{data.secondaryProfession}</span> : null}
    {!twoColumn && layout !== 'europass' ? <Contact data={data} /> : null}
  </span>;

  const mainBody = layout === 'competency'
    ? <>
      {mainSections.filter((section) => section.id !== 'skills').map((section) => <Section key={section.id} section={section} definition={definition} />)}
      <CompetencyGrid data={data} />
    </>
    : mainSections.length
      ? mainSections.map((section) => <Section key={section.id} section={section} definition={definition} />)
      : <span className="cv-document-empty">Start entering your details to see a preview.</span>;

  return <span className={classes} data-cv-template={template} data-cv-layout={layout} data-cv-accent={definition.accent} aria-label={mini ? undefined : 'CV document preview'} aria-hidden={mini ? true : undefined}>
    {header}
    <span className="cv-document-layout">
      {layout === 'europass' ? <>
        <EuropassTable data={data} profile={profile} />
        <span className="cv-document-main">{mainBody}</span>
      </> : twoColumn ? <>
        <span className="cv-document-sidebar">
          {layout === 'sidebar' ? <span className="cv-document-side-mark">APPLYKIT</span> : null}
          <Contact data={data} />
          {sideSections.map((section) => <Section key={section.id} section={section} definition={definition} />)}
        </span>
        <span className="cv-document-main">{mainBody}</span>
      </> : <span className="cv-document-main">{mainBody}</span>}
    </span>
  </span>;
}
