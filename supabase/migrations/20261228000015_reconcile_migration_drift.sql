-- ApplyKit-only fix-forward reconciliation for the three photo source URLs
-- whose stored 000008 statements diverged from the repository file.
-- This does not rewrite migration history or alter any other object.

update public.photo_specs
set official_source_url = 'https://www.canada.ca/en/immigration-refugees-citizenship/services/canadian-passports/photos.html'
where slug = 'canada-passport-online'
  and official_source_url is distinct from 'https://www.canada.ca/en/immigration-refugees-citizenship/services/canadian-passports/photos.html';

update public.photo_specs
set official_source_url = 'https://www.canada.ca/en/immigration-refugees-citizenship/services/canadian-passports/photos.html'
where slug = 'canada-passport-paper'
  and official_source_url is distinct from 'https://www.canada.ca/en/immigration-refugees-citizenship/services/canadian-passports/photos.html';

update public.photo_specs
set official_source_url = 'https://www.gov.uk/guidance/how-to-take-a-photo-for-a-visa-application-or-permission'
where slug = 'uk-visa-permission'
  and official_source_url is distinct from 'https://www.gov.uk/guidance/how-to-take-a-photo-for-a-visa-application-or-permission';
