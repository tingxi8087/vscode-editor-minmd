export type MarkdownMode = 'document' | 'reading' | 'source';
export interface ViewPreferences { mode: MarkdownMode; outlineOpen: boolean }
export const defaultPreferences: ViewPreferences = { mode: 'document', outlineOpen: true };
export function isMarkdownMode(value: unknown): value is MarkdownMode { return value === 'document' || value === 'reading' || value === 'source'; }
