import { request } from './bridge';
export interface DocumentFile { path: string; name: string; content: string }
export const files = {
  chooseMarkdownReference: (_document: string) => request<{ reference: string; name: string } | null>('reference'),
};
