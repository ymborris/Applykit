import { createHash } from 'node:crypto';

export type TranslateBatchBinding = {
  startPage: number;
  pages: string[];
  targetLanguage: string;
  inputCount: number;
};

/** Bind a retry to the exact source range, target language, and document size. */
export function translateBatchFingerprint(binding: TranslateBatchBinding): string {
  return createHash('sha256')
    .update(JSON.stringify({
      startPage: binding.startPage,
      pages: binding.pages,
      targetLanguage: binding.targetLanguage,
      inputCount: binding.inputCount,
    }))
    .digest('hex');
}
