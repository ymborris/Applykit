import { readFileSync } from 'node:fs';
import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { POST as customPost } from '@/app/api/niche/custom/route';
import { POST as teaserPost } from '@/app/api/niche/teaser/route';
import { POST as unlockPost } from '@/app/api/niche/unlock/route';
import { calculateMargin } from '@/lib/niche-calculator';
import { createLaunchPackPdf } from '@/lib/niche-pdf';
import { mergePlanner, sanitizePlanner } from '@/lib/niche-planner';
import { defaultNicheConstraints, type NicheConstraints, type PlannerProgress } from '@/lib/niche-types';
import {
  buildReportSet,
  buildTeaser,
  normalizeNicheConstraints,
  rankNiches,
} from '@/lib/server/niche-research';

function constraints(patch: Partial<NicheConstraints> = {}): NicheConstraints {
  return normalizeNicheConstraints({ ...defaultNicheConstraints, ...patch });
}

describe('Niche Finder curated ranking and server redaction', () => {
  it('returns exactly three ranked reports but only rank/title/audience for locked cards', () => {
    const input = constraints({ keyword: 'fashion' });
    const full = buildReportSet(input);
    const teaser = buildTeaser(input);
    expect(full?.niches).toHaveLength(3);
    expect(teaser.niches).toHaveLength(3);
    expect(teaser.niches.map((niche) => niche.rank)).toEqual([1, 2, 3]);
    const [first, ...locked] = teaser.niches;
    expect('productIdeas' in first).toBe(true);
    for (const niche of locked) {
      expect(Object.keys(niche).sort()).toEqual(['audience', 'rank', 'title']);
      expect('productIdeas' in niche).toBe(false);
      expect('plannerTemplate' in niche).toBe(false);
    }
    const wire = JSON.stringify(teaser);
    expect(wire).not.toContain('"plannerTemplate"');
    expect(wire).not.toContain('"platformComparison"');
    expect(wire).not.toContain('"supplierComparison"');
    for (const niche of full!.niches.slice(1)) {
      expect(wire).not.toContain(niche.productIdeas[0]);
      expect(wire).not.toContain(niche.sellingPlan.positioning);
      expect(wire).not.toContain(niche.plannerTemplate.daily[0].description);
    }
    expect(first && 'plannerOutline' in first ? first.plannerOutline.daily : []).toHaveLength(7);
    expect(first && 'plannerOutline' in first ? first.plannerOutline.weekly : []).toHaveLength(4);
  });

  it('is deterministic and exposes transparent weights totaling 100', () => {
    const input = constraints({ keyword: 'digital planner', productType: 'digital', platform: 'shopify' });
    const first = buildReportSet(input);
    const second = buildReportSet(input);
    expect(first).toEqual(second);
    expect(first?.niches.map((niche) => niche.rank)).toEqual([1, 2, 3]);
    for (const niche of first?.niches ?? []) {
      expect(niche.productIdeas.length).toBeGreaterThanOrEqual(1);
      expect(niche.productIdeas.length).toBeLessThanOrEqual(3);
      expect(niche.fitScore).toBeGreaterThanOrEqual(0);
      expect(niche.fitScore).toBeLessThanOrEqual(100);
      expect(niche.fitBreakdown.reduce((sum, factor) => sum + factor.weight, 0)).toBe(100);
      expect(Math.round(niche.fitBreakdown.reduce((sum, factor) => sum + factor.points, 0))).toBe(niche.fitScore);
      for (const id of ['demand', 'competition', 'margin', 'effort', 'ipRisk', 'seasonality']) {
        expect(niche.fitBreakdown.some((factor) => factor.id === id)).toBe(true);
      }
      expect(niche.evidenceLinks.every((link) => /^\d{4}-\d{2}-\d{2}$/.test(link.date))).toBe(true);
      expect(niche.plannerTemplate.daily).toHaveLength(7);
      expect(niche.plannerTemplate.weekly).toHaveLength(4);
    }
    expect(first?.niches.find((niche) => niche.id === 'digital-products')?.fitBreakdown.find((factor) => factor.id === 'constraint')?.explanation).toContain('business model digital: match');
  });

  it('prioritizes a direct keyword match over a related card', () => {
    const report = buildReportSet(constraints({ keyword: 'fashion' }));
    expect(report?.niches[0].id).toBe('apparel-clothing');
    expect(report?.niches[0].matchType).toBe('direct');
  });

  it('uses the supplied constraints in scoring instead of ignoring them', () => {
    const lowBudget = buildReportSet(constraints({ keyword: 'fashion', budget: 'low' }));
    const highBudget = buildReportSet(constraints({ keyword: 'fashion', budget: 'high' }));
    const lowWeights = lowBudget?.niches[0].fitBreakdown.find((factor) => factor.id === 'margin')?.weight;
    const highWeights = highBudget?.niches[0].fitBreakdown.find((factor) => factor.id === 'margin')?.weight;
    expect(lowWeights).not.toBe(highWeights);
    expect(rankNiches(constraints({ keyword: 'home decor' }))).toHaveLength(3);
  });

  it('does not invent a public match for an unknown keyword, but supports an authenticated custom fallback', () => {
    const input = constraints({ keyword: 'quantum basket weaving' });
    expect(buildReportSet(input)).toBeNull();
    expect(buildReportSet(input, { customRequest: 'fashion' })).toBeNull();
    const ordinaryCustomInput = buildTeaser(input, { customRequest: 'fashion' });
    expect(ordinaryCustomInput.requiresAccount).toBe(true);
    expect(ordinaryCustomInput.customRequest).toBeUndefined();
    const guest = buildTeaser(input);
    expect(guest.requiresAccount).toBe(true);
    expect(guest.niches).toHaveLength(0);
    const custom = buildTeaser(input, { allowFallback: true, customRequest: 'A printable craft organizer for beginners' });
    expect(custom.niches).toHaveLength(3);
    expect(custom.fallback).toBe(true);
    expect(custom.customRequest).toBe('A printable craft organizer for beginners');
  });

  it('keeps the public route guest-accessible and protects custom/unlock routes without a bearer token', async () => {
    const input = constraints();
    const response = await teaserPost(new Request('http://local/api/niche/teaser', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ constraints: input }),
    }));
    expect(response.status).toBe(200);
    const payload = await response.json() as { niches: Array<Record<string, unknown>> };
    expect(payload.niches).toHaveLength(3);
    expect(Object.keys(payload.niches[1]).sort()).toEqual(['audience', 'rank', 'title']);
    for (const handler of [customPost, unlockPost]) {
      const protectedResponse = await handler(new Request('http://local/api/niche/protected', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ constraints: input }),
      }));
      expect(protectedResponse.status).toBe(401);
    }
  });
});

describe('Niche planner, calculator, and Launch Pack', () => {
  it('validates seven daily tasks and four weeks and sanitizes tool links', () => {
    const report = buildReportSet(constraints());
    const template = report!.niches[0].plannerTemplate;
    const saved: PlannerProgress = {
      ...template,
      daily: template.daily.map((task, index) => index === 0 ? { ...task, done: true, notes: 'Observed save', toolHref: 'https://evil.example' } : task),
    };
    const merged = mergePlanner(template, saved);
    expect(merged.daily[0].done).toBe(true);
    expect(merged.daily[0].notes).toBe('Observed save');
    expect(merged.daily[0].toolHref).toBe(template.daily[0].toolHref);
    expect(merged.daily[0].toolHref).not.toContain('evil.example');
    expect(() => sanitizePlanner({ ...template, daily: template.daily.slice(0, 6) })).toThrow('seven');
    expect(() => sanitizePlanner({ ...template, weekly: template.weekly.slice(0, 3) })).toThrow('four');
  });

  it('rejects duplicate planner task IDs and permits only ApplyKit destinations', () => {
    const template = buildReportSet(constraints())!.niches[0].plannerTemplate;
    const duplicate = {
      ...template,
      daily: template.daily.map((task, index) => ({ ...task, id: index < 2 ? 'duplicate' : `task-${index}` })),
    };
    expect(() => sanitizePlanner(duplicate)).toThrow('task IDs must be unique');
    const external = sanitizePlanner({ ...template, daily: template.daily.map((task, index) => index === 0 ? { ...task, toolHref: 'https://evil.example' } : task) });
    expect(external.daily[0].toolHref).toBe('/seller/studio');
    const safePrefill = sanitizePlanner({ ...template, daily: template.daily.map((task, index) => index === 0 ? { ...task, toolHref: template.daily[0].toolHref } : task) });
    expect(safePrefill.daily[0].toolHref).toBe(template.daily[0].toolHref);
  });

  it('calculates price, contribution, margin, and break-even only from user inputs', () => {
    const result = calculateMargin({
      supplierCost: 10, shipping: 2, platformFeePercent: 10, otherVariableCosts: 1,
      fixedCosts: 30, targetMarginPercent: 20, price: 50,
    });
    expect(result.variableCostAtPrice).toBe(18);
    expect(result.contributionPerUnit).toBe(32);
    expect(result.marginPercent).toBe(64);
    expect(result.suggestedPrice).toBeCloseTo(13 / 0.7);
    expect(result.breakEvenUnits).toBe(1);
    expect(() => calculateMargin({
      supplierCost: -1, shipping: 0, platformFeePercent: 0, otherVariableCosts: 0,
      fixedCosts: 0, targetMarginPercent: 0, price: 10,
    })).toThrow('non-negative');
  });

  it('creates a real PDF containing all three unlocked reports and saved planner data', async () => {
    const report = buildReportSet(constraints());
    const niche = report!.niches[0];
    const planner = mergePlanner(niche.plannerTemplate, {
      ...niche.plannerTemplate,
      daily: niche.plannerTemplate.daily.map((task, index) => index === 0 ? { ...task, done: true, notes: 'Saved browser note' } : task),
    });
    const blob = await createLaunchPackPdf(report!, [{ nicheId: niche.id, planner, updatedAt: new Date().toISOString() }]);
    expect(blob.type).toBe('application/pdf');
    const document = await PDFDocument.load(new Uint8Array(await blob.arrayBuffer()));
    expect(document.getPageCount()).toBeGreaterThan(1);
  });

  it('includes the custom brief and saved planner notes in the exported PDF', async () => {
    const customRequest = 'A printable craft organizer for beginners';
    const report = buildReportSet(constraints({ keyword: 'quantum basket weaving' }), { allowFallback: true, customRequest });
    const niche = report!.niches[0];
    const planner = mergePlanner(niche.plannerTemplate, {
      ...niche.plannerTemplate,
      daily: niche.plannerTemplate.daily.map((task, index) => index === 0 ? { ...task, notes: 'Saved browser note' } : task),
    });
    const blob = await createLaunchPackPdf(report!, [{ nicheId: niche.id, planner, updatedAt: new Date().toISOString() }]);
    const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const loadingTask = getDocument({
      data: new Uint8Array(await blob.arrayBuffer()),
      standardFontDataUrl: new URL('../node_modules/pdfjs-dist/standard_fonts/', import.meta.url).href,
      verbosity: 0,
    });
    const document = await loadingTask.promise;
    const pages = await Promise.all(Array.from({ length: document.numPages }, (_, index) => document.getPage(index + 1)));
    const text = (await Promise.all(pages.map((page) => page.getTextContent()))).map((content) => content.items.map((item) => 'str' in item ? item.str : '').join(' ')).join(' ');
    expect(text).toContain(`Custom brief: ${customRequest}`);
    expect(text).toContain('Saved browser note');
    await loadingTask.destroy();
  });

  it('requires a read-only quote before the atomic Niche unlock', () => {
    const client = readFileSync('components/seller-research.tsx', 'utf8');
    const migration = readFileSync('supabase/migrations/20261228000012_admin_operations_and_v2.sql', 'utf8');
    expect(client).toContain("action: 'quote'");
    expect(client).toContain('Confirm all 3 Launch Reports');
    expect(client).toContain('No credit has been charged yet');
    expect(migration).toContain('create or replace function public.quote_niche_launch_reports(');
    expect(migration).toContain("p_user_id, 'niche-report', null, null, 1, null, true");
  });

  it('keeps locked catalog content out of client modules and keeps the unlock SQL atomic', () => {
    for (const path of ['components/seller-research.tsx', 'components/niche-report-card.tsx', 'components/niche-planner.tsx', 'lib/niche-pdf.ts']) {
      const source = readFileSync(path, 'utf8');
      expect(source).not.toContain('NICHE_CARDS');
      expect(source).not.toContain('Reversible linen-blend capsule tee');
    }
    const sql = readFileSync('supabase/migrations/20261228000009_niche_launch_reports.sql', 'utf8');
    expect(sql).toContain('reserve_download_v2(');
    expect(sql).toContain('pg_advisory_xact_lock');
    expect(sql).toContain('p_custom_request_id');
    expect(sql).toContain('complete_download');
    expect(sql).toContain('on conflict (user_id, report_id, niche_id)');
  });
});
