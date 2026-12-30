import { PDFDocument, StandardFonts, rgb, type PDFFont } from 'pdf-lib';
import { blobFromBytes } from '@/lib/blob';
import { mergePlanner } from '@/lib/niche-planner';
import type { NicheReportSet, SavedPlanner } from '@/lib/niche-types';

function ascii(value: string) {
  return value.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^\x20-\x7E\n]/g, ' ');
}

/** Build a report + saved-planner PDF without importing the niche catalog. */
export async function createLaunchPackPdf(reportSet: NicheReportSet, savedPlanners: SavedPlanner[] = []): Promise<Blob> {
  if (reportSet.niches.length !== 3) throw new Error('A Launch Pack needs exactly three unlocked niche reports.');
  const document = await PDFDocument.create();
  document.setTitle('ApplyKit Niche Finder Launch Pack');
  const regular = await document.embedFont(StandardFonts.Helvetica);
  const bold = await document.embedFont(StandardFonts.HelveticaBold);
  let page = document.addPage([595, 842]);
  let y = 800;

  function write(text: string, options: { size?: number; font?: PDFFont; gap?: number; indent?: number } = {}) {
    const size = options.size ?? 10;
    const font = options.font ?? regular;
    const gap = options.gap ?? 5;
    const indent = options.indent ?? 48;
    const words = ascii(text).split(/\s+/).filter(Boolean);
    const lines: string[] = [];
    let line = '';
    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word;
      if (line && font.widthOfTextAtSize(candidate, size) > 495 - indent + 48) {
        lines.push(line); line = word;
      } else line = candidate;
    }
    if (line) lines.push(line);
    for (const output of lines.length ? lines : ['']) {
      if (y < 55) { page = document.addPage([595, 842]); y = 800; }
      page.drawText(output, { x: indent, y, size, font, color: rgb(0.09, 0.14, 0.24) });
      y -= size + gap;
    }
  }
  function heading(text: string) {
    y -= 8;
    write(text, { size: 15, font: bold, gap: 8 });
  }

  write('ApplyKit Niche Finder Launch Pack', { size: 23, font: bold, gap: 12 });
  write('Three ranked curated niches, selling plans, and your saved operating planner.', { size: 11, font: bold, gap: 10 });
  write(`Report key: ${reportSet.reportKey}`);
  write(`Keyword: ${reportSet.constraints.keyword} | Platform: ${reportSet.constraints.platform} | Business model: ${reportSet.constraints.productType}`);
  write(`Budget: ${reportSet.constraints.budget} | Time: ${reportSet.constraints.time} | Skills: ${reportSet.constraints.skills} | Country: ${reportSet.constraints.country}`);
  if (reportSet.customRequest) write(`Custom brief: ${reportSet.customRequest}`, { font: bold });
  write('Editorial scores and links are not live market measurements. No search volumes, sales, CPCs, or trend numbers are invented. ApplyKit first-party interest is not connected.', { gap: 12 });

  for (const niche of reportSet.niches) {
    heading(`#${niche.rank} ${niche.title} — fit ${niche.fitScore}/100`);
    write(`Audience: ${niche.audience}`);
    write(`Problem: ${niche.problem}`);
    write(`Match: ${niche.matchType} | Evidence badge: ${niche.badge}`);
    write('Fit breakdown (editorial/input scores; weights total 100):', { font: bold });
    for (const factor of niche.fitBreakdown) {
      write(`${factor.label}: ${factor.score}/100 x ${factor.weight}% = ${factor.points} points. ${factor.explanation} [${factor.badge}]`, { size: 9, indent: 58 });
    }
    write(`Product ideas: ${niche.productIdeas.join('; ')}`);
    write(`Best platform: ${niche.platformRecommendation.primary.name}. ${niche.platformRecommendation.primary.reason}`);
    write(`Backup platform: ${niche.platformRecommendation.backup.name}. ${niche.platformRecommendation.backup.reason}`);
    write(`Positioning: ${niche.sellingPlan.positioning}`);
    write(`Offer: ${niche.sellingPlan.offer}`);
    write(`First products: ${niche.sellingPlan.firstProducts.join('; ')}`);
    write(`Price/margin: ${niche.sellingPlan.priceMarginSummary}`);
    write('Platform setup:', { font: bold });
    for (const step of niche.sellingPlan.setupSteps) write(`- ${step}`, { indent: 58 });
    write('Organic traffic/content plan:', { font: bold });
    for (const step of niche.sellingPlan.organicPlan) write(`- ${step}`, { indent: 58 });
    write(`Risks/IP: ${niche.risks.join(' ')}`);
    for (const link of niche.evidenceLinks) write(`Evidence [${link.badge}] ${link.label} (${link.date}): ${link.url}. ${link.note}`, { size: 9 });
    write(`ApplyKit user interest: ${niche.interest.note}`, { size: 9 });

    heading(`Platform and supplier review — ${niche.title}`);
    for (const platform of niche.platformComparison) {
      write(`${platform.name}: ${platform.reason} [${platform.badge}; editorial date ${platform.lastCheckedDate}] ${platform.url}`, { size: 9 });
    }
    for (const supplier of niche.supplierComparison) {
      write(`Supplier/terms: ${supplier.name}. ${supplier.note} [${supplier.badge}; last checked: ${supplier.lastCheckedDate || 'not checked'}]`, { size: 9 });
    }
    write('Margin calculator: enter actual supplier cost, shipping, platform fee %, other variable costs, fixed costs, target margin, and price. Suggested price and break-even units are calculated only from those inputs.', { size: 9 });

    const saved = savedPlanners.find((item) => item.nicheId === niche.id);
    const planner = mergePlanner(niche.plannerTemplate, saved?.planner ?? null);
    heading(`7-day validation sprint — ${niche.title}`);
    for (const task of planner.daily) {
      write(`Day ${task.id.replace('day-', '')} [${task.done ? 'done' : 'todo'}] ${task.title}: ${task.description}`, { size: 9 });
      write(`ApplyKit: ${task.toolLabel} — ${task.toolHref}${task.notes ? ` | Notes: ${task.notes}` : ''}`, { size: 8, indent: 58 });
    }
    heading(`Weekly operating planner — ${niche.title}`);
    for (const week of planner.weekly) {
      write(`Week ${week.week} [${week.done ? 'done' : 'todo'}] Publish: ${week.publishRhythm}`, { size: 9 });
      write(`Engagement: ${week.engagement}`, { size: 9 });
      write(`Observed metrics — views: ${week.metrics.views || '—'}, saves: ${week.metrics.saves || '—'}, clicks: ${week.metrics.clicks || '—'}, sales: ${week.metrics.sales || '—'}`, { size: 9 });
      write(`Keyword/price adjustment: ${week.keywordPriceAdjustment}`, { size: 9 });
      write(`Reorder winner: ${week.reorderWinner}`, { size: 9 });
    }
    write(`Launch-board status: ${planner.launchBoard.status}`, { font: bold });
    y -= 12;
  }

  write('Generated as an ApplyKit editorial planning aid. Currency and actual costs are supplied by the seller; no price quote is included.', { size: 8, gap: 4 });
  return blobFromBytes(await document.save());
}
