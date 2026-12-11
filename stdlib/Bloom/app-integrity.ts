// `AppIntegrity.bloom` on the web (`extern module "./app-integrity"`), and in Bun or Node for `bloom test`: a browser has no
// integrity token to give. It proves which site it is by the `Origin` header it sends, which a page cannot set, so a server that
// asks for an app's proof reads that instead.

/** How this platform proves the app: none here. */
export function appIntegrityMethod(): string {
  return 'none';
}

/** Always `["1", "web"]`: unsupported. */
export async function appIntegrityPlayToken(
  _cloudProjectNumber: string,
  _requestHash: string,
): Promise<string[]> {
  return ['1', 'web'];
}
