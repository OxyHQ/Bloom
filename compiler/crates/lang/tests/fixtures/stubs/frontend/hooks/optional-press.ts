// A hook whose result is inferred, its optional parameter possibly absent (Mention's
// useResolvedProfileIdentity): `press` is `(() => void) | undefined`.
export function useOptionalPress(onPress?: () => void, href?: string) {
  return { press: onPress ?? (href ? () => console.log(href) : undefined) };
}
