// A stand-in for the React the drafts import: React is no dependency of Bloom since the React kit left, so CI installs none, and the
// drafts read whichever copy a machine happened to keep. As React's own declarations type what they name.
export type ReactNode = ReactElement | string | number | boolean | null | undefined | readonly ReactNode[];
export interface ReactElement<P = unknown> {
  type: unknown;
  props: P;
  key: string | null;
}
export type ComponentType<P = {}> = (props: P) => ReactNode;
export type FC<P = {}> = (props: P) => ReactNode;
export interface MutableRefObject<T> {
  current: T;
}
export type SetStateAction<S> = S | ((prevState: S) => S);
export type Dispatch<A> = (value: A) => void;
export type DependencyList = readonly unknown[];
export declare function useState<S>(initialState: S | (() => S)): [S, Dispatch<SetStateAction<S>>];
export declare function useEffect(effect: () => void | (() => void), deps?: DependencyList): void;
export declare function useMemo<T>(factory: () => T, deps: DependencyList): T;
export declare function useCallback<T extends Function>(callback: T, deps: DependencyList): T;
export declare function useRef<T>(initialValue: T): MutableRefObject<T>;
export declare function memo<P>(component: ComponentType<P>): ComponentType<P>;
export declare function lazy<T extends ComponentType<any>>(factory: () => Promise<{ default: T }>): T;
export declare function Activity(props: { mode?: 'visible' | 'hidden'; children?: ReactNode }): ReactNode;
declare namespace React {
  type FC<P = {}> = (props: P) => ReactNode;
  type ReactNode = import('./react').ReactNode;
  type ReactElement<P = unknown> = import('./react').ReactElement<P>;
  const memo: typeof import('./react').memo;
}
export default React;
