import { apiErrorResponse } from '@/lib/api-error';
import { getRequestUser, getServerSupabase } from '@/lib/server-supabase';
import { PROVIDER_UNIT_KEYS, providerUnitDecision, type ProviderUnitConfig } from '@/src/lib/v2-margins';

export async function GET(request: Request) {
  try {
    await getRequestUser(request);
    const requested = new URL(request.url).searchParams.get('unit');
    if (requested && !PROVIDER_UNIT_KEYS.includes(requested as typeof PROVIDER_UNIT_KEYS[number])) {
      return Response.json({ error: 'Unknown provider unit.' }, { status: 400 });
    }
    let query = getServerSupabase().from('provider_unit_controls').select('unit,status,spike_status,measured_cost_usd,credit_cost,monthly_budget_usd,evidence');
    if (requested) query = query.eq('unit', requested);
    const { data, error } = await query;
    if (error) throw error;
    const units = (data ?? []).map((row) => {
      const config: ProviderUnitConfig = {
        unit: row.unit as ProviderUnitConfig['unit'],
        status: row.status as ProviderUnitConfig['status'],
        spike_status: row.spike_status as ProviderUnitConfig['spike_status'],
        measured_cost_usd: row.measured_cost_usd,
        credit_cost: row.credit_cost,
        monthly_budget_usd: row.monthly_budget_usd,
        evidence: row.evidence,
      };
      const decision = providerUnitDecision(config);
      return {
        unit: config.unit,
        status: decision.status,
        reason: decision.reason,
        creditCost: decision.creditCost,
        credit_cost: decision.creditCost,
        spike_status: config.spike_status,
        measured_cost_usd: config.measured_cost_usd,
        monthlyBudgetUsd: row.monthly_budget_usd,
      };
    });
    return Response.json({ units });
  } catch (caught) {
    return apiErrorResponse(caught);
  }
}
