// expo-router's `Redirect`, as its declarations write it: a component that draws nothing.
export type RedirectProps = {
  href: string;
  withAnchor?: boolean;
};
export declare function Redirect({ href, withAnchor }: RedirectProps): null;
