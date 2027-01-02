export type PassCapPass = 'general-pass' | 'job-search-pass' | 'student-pass';
export type TranslatePassCap = {
  passType: PassCapPass;
  capBlocks: number;
  intervalDays: 30 | 90;
};

/** Translate caps are block-based, never page-based. */
export const TRANSLATE_PASS_CAPS: readonly TranslatePassCap[] = [
  { passType: 'job-search-pass', capBlocks: 6, intervalDays: 30 },
  { passType: 'student-pass', capBlocks: 10, intervalDays: 90 },
  { passType: 'general-pass', capBlocks: 20, intervalDays: 90 },
] as const;

export const PASS_CAP_PRECEDENCE: readonly PassCapPass[] = ['general-pass', 'job-search-pass', 'student-pass'];

export function passCapFor(passType: string): TranslatePassCap | undefined {
  const normalized = passType === 'all-access-pass' || passType === 'all_access_pass_90d' ? 'general-pass' : passType;
  return TRANSLATE_PASS_CAPS.find((cap) => cap.passType === normalized);
}

export function isGeneralPass(passType: string): boolean {
  return ['general-pass', 'all-access-pass', 'all_access_pass_90d'].includes(passType);
}

export function isSpecificTranslatePass(passType: string): boolean {
  return passType === 'job-search-pass' || passType === 'student-pass';
}

export function translateBlocksForCharacters(characterCount: number): number {
  if (!Number.isSafeInteger(characterCount) || characterCount < 1 || characterCount > 100_000) {
    throw new Error('Choose between 1 and 100,000 Unicode source characters.');
  }
  return Math.ceil(characterCount / 10_000);
}

export type PassSelectionInput = {
  passType: string;
  usedBlocks: number;
  requestedBlocks: number;
  active?: boolean;
};

/** Pure decision helper; the RPC repeats this under row/advisory locks. */
export function selectTranslatePass(candidates: PassSelectionInput[]): {
  selected?: PassSelectionInput;
  capExhausted: boolean;
} {
  let capExhausted = false;
  const ordered = [...candidates].sort((a, b) => PASS_CAP_PRECEDENCE.indexOf(a.passType as PassCapPass) - PASS_CAP_PRECEDENCE.indexOf(b.passType as PassCapPass));
  for (const candidate of ordered) {
    if (candidate.active === false) continue;
    const cap = passCapFor(candidate.passType);
    if (!cap || !Number.isSafeInteger(candidate.usedBlocks) || candidate.usedBlocks < 0) continue;
    if (candidate.usedBlocks + candidate.requestedBlocks <= cap.capBlocks) return { selected: candidate, capExhausted };
    capExhausted = true;
  }
  return { capExhausted };
}

export function passCapFallbackReason(capExhausted: boolean): 'pass_cap_fallback' | 'download' {
  return capExhausted ? 'pass_cap_fallback' : 'download';
}
