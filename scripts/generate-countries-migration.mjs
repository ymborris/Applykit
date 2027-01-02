import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const countries = require('i18n-iso-countries');
countries.registerLocale(require('i18n-iso-countries/langs/en.json'));
const names = countries.getNames('en');
const rows = Object.entries(names)
  .filter(([code]) => code !== 'XK')
  .map(([code, name]) => ({ code, name: String(name) }))
  .sort((a, b) => a.name.localeCompare(b.name));

if (rows.length !== 249) throw new Error(`Expected 249 ISO entries, received ${rows.length}`);
const values = rows
  .map(({ code, name }) => `  ('${code}', '${name.replaceAll("'", "''")}', 'requirements_being_verified')`)
  .join(',\n');
const sql = `-- Seed the complete ISO 3166-1 alpha-2 reference for ApplyKit.\n-- XK is user-assigned, not an ISO 3166-1 alpha-2 code, and is excluded.\ninsert into public.countries (code, name, catalog_status) values\n${values}\non conflict (code) do update set name = excluded.name;\n`;
writeFileSync(new URL('../supabase/migrations/20261228000001_seed_countries.sql', import.meta.url), sql);
console.log(`Wrote ${rows.length} country rows.`);
