// A stand-in for the React types and hooks the fixtures and their stubs name: React is no dependency of Bloom since the React kit
// left, so CI installs none, and the fixtures read whichever copy a machine happened to keep.
export type ReactNode =
  | ReactElement
  | string
  | number
  | boolean
  | null
  | undefined
  | readonly ReactNode[];
export interface ReactElement<P = unknown> {
  type: unknown;
  props: P;
  key: string | null;
}
export type ComponentType<P = {}> = (props: P) => ReactNode;
export type ComponentProps<T> = T extends (props: infer P) => unknown ? P : never;
export interface RefObject<T> {
  current: T;
}
export type RefCallback<T> = (instance: T | null) => void | (() => void);
export type Ref<T> = RefCallback<T> | RefObject<T | null> | null;
export type DependencyList = readonly unknown[];
export type SetStateAction<S> = S | ((prevState: S) => S);
export type Dispatch<A> = (value: A) => void;
export declare function useState<S>(initialState: S | (() => S)): [S, Dispatch<SetStateAction<S>>];
export declare function useEffect(effect: () => void | (() => void), deps?: DependencyList): void;
export declare function useMemo<T>(factory: () => T, deps: DependencyList): T;
export declare function useCallback<T extends Function>(callback: T, deps: DependencyList): T;
export declare function useId(): string;
export declare function memo<P>(component: ComponentType<P>): ComponentType<P>;
export declare namespace JSX {
  type Element = ReactElement;
}
declare const React: {
  readonly memo: typeof memo;
};
export default React;
