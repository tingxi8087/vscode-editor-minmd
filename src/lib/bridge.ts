import type { ViewPreferences } from './preferences';
export interface DocumentMessage { type: 'document'; text: string; version: number; base: string; name: string; dirty: boolean; own?: boolean; seq?: number; conflict?: boolean; error?: string; saved?: boolean; anchor?: string; preferences?: ViewPreferences }
interface VSCodeAPI { postMessage(message: unknown): void; getState(): any; setState(state: unknown): void }
declare global { interface Window { acquireVsCodeApi?: () => VSCodeAPI } }
const vscode = window.acquireVsCodeApi?.();
let sequence = 0;
const requests = new Map<number, { resolve: (value: any) => void; reject: (error: Error) => void; timer: ReturnType<typeof setTimeout> }>();
export interface PreferencesMessage { type: 'preferences'; preferences: ViewPreferences; error?: string }
const preferenceListeners = new Set<(message: PreferencesMessage) => void>();
export function onPreferences(listener: (message: PreferencesMessage) => void) { preferenceListeners.add(listener); return () => { preferenceListeners.delete(listener); }; }
const listeners = new Set<(message: DocumentMessage) => void>();
export const hostAvailable = !!vscode;
export function post(message: unknown) { vscode?.postMessage(message); }
export function request<T = any>(method: string, args: object = {}): Promise<T> {
  if (!vscode) return Promise.reject(new Error('请在 VS Code 中使用此功能'));
  const id = ++sequence;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { requests.delete(id); reject(new Error('操作超时，请重试')); }, 120_000);
    requests.set(id, { resolve, reject, timer }); post({ type: 'request', id, method, args });
  });
}
window.addEventListener('message', event => {
  const message = event.data;
  if (message?.type === 'preferences' && message.preferences) preferenceListeners.forEach(listener => listener(message));
  if (message?.type === 'document' && typeof message.text === 'string') listeners.forEach(listener => listener(message));
  if (message?.type === 'response') {
    const pending = requests.get(message.id); if (!pending) return;
    requests.delete(message.id); clearTimeout(pending.timer);
    if (message.error) pending.reject(new Error(message.error)); else pending.resolve(message.value);
  }
});
export function onDocument(listener: (message: DocumentMessage) => void) { listeners.add(listener); return () => { listeners.delete(listener); }; }
export const viewState = { get: () => vscode?.getState(), set: (state: unknown) => vscode?.setState(state) };
