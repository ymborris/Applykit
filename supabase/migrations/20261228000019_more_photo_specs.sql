-- Phase 5 addendum (founder request): two additional launch-enabled photo
-- specifications verified against official sources on 2026-12-30 — the U.S.
-- passport book paper-application photo and the France-Visas official Schengen
-- visa photograph sheet. Insert-only seeds, exactly like migration 000008:
-- a later administrator review or local edit must never be overwritten by a
-- migration replay. Both presets enable geometric crop/resize only; the
-- issuing authority makes the final acceptance decision.

insert into public.photo_specs (
  slug, country_code, category, category_label, document_channel,
  verification_status, launch_enabled, requirements, official_source_url,
  last_verified_date, conflicts, disclaimer
) values
  ('us-passport-book', 'US', 'passport_paper', 'U.S. passport book — paper application photo (DS-11/DS-82)', 'paper_print', 'verified', true,
   '{"allowedOperations":["crop","resize"],"referenceOnly":false}'::jsonb,
   'https://travel.state.gov/content/travel/en/passports/how-apply/photos.html', date '2026-12-30', '[]'::jsonb,
   'ApplyKit helps with sizing and formatting. The issuing authority makes the final decision.'),
  ('france-schengen-visa', 'FR', 'visa_print', 'France / Schengen short-stay visa — ICAO photograph (application file)', 'paper_print', 'verified', true,
   '{"allowedOperations":["crop","resize"],"referenceOnly":false}'::jsonb,
   'https://france-visas.gouv.fr/documents/d/france-visas/iso_iec_fv_visa_photograph_requirements_en', date '2026-12-30', '[]'::jsonb,
   'ApplyKit helps with sizing and formatting. The issuing authority makes the final decision.')
on conflict (slug) do nothing;
