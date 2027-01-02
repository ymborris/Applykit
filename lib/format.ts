export function fileNameWithoutExtension(name: string): string {
  return name.replace(/\.[^.]+$/, '') || 'applykit-file';
}
