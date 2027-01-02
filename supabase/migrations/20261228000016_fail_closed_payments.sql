-- Fail closed for new front-end checkout creation while the real catalog is draft.
-- Leave credits_enabled and netlify_monitoring_enabled unchanged.
-- Sandbox mocks remain available only through the sandbox runtime guards.

update public.admin_platform_controls
set front_end_payments_enabled = false,
    updated_at = now()
where id = true
  and front_end_payments_enabled is distinct from false;
