import countries from 'i18n-iso-countries';
import english from 'i18n-iso-countries/langs/en.json';

countries.registerLocale(english);

export type Country = {
  code: string;
  name: string;
};

// The locale also contains the user-assigned XK code. ISO 3166-1 alpha-2 has
// 249 codes, so XK is deliberately excluded from the public country reference.
const names = countries.getNames('en') as Record<string, string>;

export const WORLD_COUNTRIES: Country[] = Object.entries(names)
  .filter(([code]) => code !== 'XK')
  .map(([code, name]) => ({ code, name }))
  .sort((a, b) => a.name.localeCompare(b.name));

export function countryName(code: string): string {
  return WORLD_COUNTRIES.find((country) => country.code === code)?.name ?? code;
}
