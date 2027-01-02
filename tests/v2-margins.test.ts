import { describe, expect, it } from 'vitest';
import {
  marginCreditCost,
  providerUnitDecision,
  validateProviderInput,
} from '@/src/lib/v2-margins';

describe('v2 provider margin gate', () => {
  it('fails closed for missing, invalid, or excessive measured costs', () => {
    expect(marginCreditCost('ai-essay', null)).toBeNull();
    expect(marginCreditCost('ai-essay', -1)).toBeNull();
    expect(marginCreditCost('ai-essay', 0.76)).toBeNull();
    expect(marginCreditCost('ai-essay', 0.35)).toBe(1);
    expect(marginCreditCost('ai-essay', 0.36)).toBe(2);
  });

  it('never prices Translate below two credits', () => {
    expect(marginCreditCost('translate-pdf', 0)).toBe(2);
    expect(marginCreditCost('translate-pdf', 0.75)).toBe(2);
    expect(marginCreditCost('translate-pdf', 0.76)).toBeNull();
  });

  it('requires persisted spike, tariff, and active state to agree', () => {
    const base = {
      unit: 'ai-essay' as const, status: 'active' as const, spike_status: 'passed' as const,
      measured_cost_usd: 0.3, credit_cost: 1, monthly_budget_usd: 1,
      evidence: { cost_spike_passed: true },
    };
    expect(providerUnitDecision(base).status).toBe('active');
    expect(providerUnitDecision({ ...base, credit_cost: 2 }).status).toBe('inactive');
    expect(providerUnitDecision({ ...base, monthly_budget_usd: 0 }).status).toBe('inactive');
    expect(providerUnitDecision({ ...base, evidence: {} }).status).toBe('inactive');
    const translate = { ...base, unit: 'translate-pdf' as const, credit_cost: 2 as const };
    expect(providerUnitDecision(translate).status).toBe('inactive');
    expect(providerUnitDecision({ ...translate, evidence: { cost_spike_passed: true, layout_sample_reviewed: true } }).status).toBe('active');
    expect(providerUnitDecision({ ...base, status: 'locked' }).status).toBe('locked');
    expect(providerUnitDecision(null).status).toBe('locked');
  });

  it('validates word and page input limits separately', () => {
    expect(validateProviderInput('ai-essay', 2000)).toBe(2000);
    expect(() => validateProviderInput('ai-essay', 2001)).toThrow('2,000');
    expect(validateProviderInput('translate-pdf', 11)).toBe(11);
    expect(() => validateProviderInput('translate-pdf', 0)).toThrow('pages');
  });
});
