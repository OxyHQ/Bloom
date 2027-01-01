# Bloom is the React UI library for Expo and the web

Accepted on 2027-01-01. Supersedes ADRs 0001 through 0004.

Use TypeScript and React components from the released `@oxy.so/bloom` package.
Use the app's Expo host and Expo Router where already adopted. Existing NativeWind
applications keep their Metro configuration. Bloom exposes its theme, tokens and
typed props to all hosts.

Apps own routes, user data and actions. Shared components own layout, controls,
focus, gestures and accessibility. Extend their public variants when several
screens need the same behaviour. Verify the published package in an actual consumer.

The baseline is the public 24.5.0 package. The later development tree removed
`page-header` and `page-footer`, which consumers still import. Keep these paths
until a separately coordinated change moves their callers. The previous compiler
and its hosts are available in Git history at `6459cbb7cd2482bd95f67c55e42700c294c4889e`.
New work uses the React component library and published workspace packages.

Restore clients without rolling back service data, contracts or persistence.
Check old UI against today's API before enabling an action. For example, the
current Mention post uses a heart and likes. Poll choices have their own API.
