// A TS callback that may finish later (`void | Promise<void>`), and a promise that may be absent.
export type Load = (id: string) => void | Promise<void>;
export declare function maybeName(id: string): Promise<string> | undefined;
