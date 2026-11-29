// A TS props interface whose callback a closure is typed by (Mention's AccountSettingsProps).
export interface SettingsProps {
  accountId: string;
  onUpdated?: (account: { id: string }, change: { cleared: boolean }) => void;
}
export declare function note(id: string, cleared: boolean): void;
