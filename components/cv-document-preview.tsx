import type { CvDocumentData, CvSection } from '@/lib/cv-document';
import { getCvDocumentData } from '@/lib/cv-document';
import type { Profile } from '@/lib/profile';
import { getCvTemplateDefinition, type CvTemplate } from '@/lib/cv-templates';

function Section({ section }: { section: CvSection }) {
  return <span className={`cv-document-section cv-document-section-${section.id}`}>
    <span className="cv-document-section-title">{section.title}</span>
    <span className="cv-document-section-text">{section.text}</span>
  </span>;
}

function Contact({ data }: { data: CvDocumentData }) {
  if (!data.contact) return null;
  return <span className="cv-document-contact">{data.contact}</span>;
}

/**
 * A small, semantic rendering of the same profile sections used by the PDF.
 * Spans keep this component valid inside the template-picker buttons.
 */
export function CvDocumentPreview({ profile, template, mini = false }: { profile: Profile; template: CvTemplate; mini?: boolean }) {
  const data = getCvDocumentData(profile);
  const definition = getCvTemplateDefinition(template);
  const sidebar = definition.layout === 'sidebar';
  const sideSections = sidebar ? data.sections.filter((section) => section.id === 'skills' || section.id === 'education') : [];
  const mainSections = sidebar ? data.sections.filter((section) => !sideSections.includes(section)) : data.sections;
  const classes = `cv-document template-${template} cv-layout-${definition.layout} ${mini ? 'cv-document-mini' : ''}`;

  return <span className={classes} data-cv-template={template} data-cv-layout={definition.layout} data-cv-accent={definition.accent} aria-label={mini ? undefined : 'CV document preview'} aria-hidden={mini ? true : undefined}>
    <span className="cv-document-header">
      <span className="cv-document-name">{data.name}</span>
      {data.headline ? <span className="cv-document-headline">{data.headline}</span> : null}
      {data.secondaryProfession ? <span className="cv-document-profession">{data.secondaryProfession}</span> : null}
      {!sidebar ? <Contact data={data} /> : null}
    </span>
    <span className="cv-document-layout">
      {sidebar ? <span className="cv-document-sidebar">
        <span className="cv-document-side-mark">APPLYKIT</span>
        <Contact data={data} />
        {sideSections.map((section) => <Section key={section.id} section={section} />)}
      </span> : null}
      <span className="cv-document-main">
        {mainSections.length ? mainSections.map((section) => <Section key={section.id} section={section} />) : <span className="cv-document-empty">Start entering your details to see a preview.</span>}
      </span>
    </span>
  </span>;
}
