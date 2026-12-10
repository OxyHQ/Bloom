// The platform the editor checks for (the status bar's `web`, `android`, `ios` or `all`): the
// language server resolves the platform's files (`X.web.bloom`, `X.android.bloom`, then
// `X.native.bloom` off the web, then `X.bloom`) and reads its `#if os(…)` branches; `all` checks
// each platform's. Kept per workspace.
const vscode = require('vscode');

const PLATFORMS = [
  {
    id: 'all',
    label: 'All platforms',
    icon: 'layers',
    detail: 'each #if os(…) branch checked; platform files as the build of each picks them',
  },
  { id: 'web', label: 'Web', icon: 'globe', detail: 'X.web.bloom, then X.bloom' },
  {
    id: 'android',
    label: 'Android',
    icon: 'device-mobile',
    detail: 'X.android.bloom, then X.native.bloom, then X.bloom',
  },
  {
    id: 'ios',
    label: 'iOS',
    icon: 'device-mobile',
    detail: 'X.ios.bloom, then X.native.bloom, then X.bloom',
  },
];

function activate(state) {
  const { context } = state;
  const item = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
  item.command = 'bloom.platform.choose';
  context.subscriptions.push(item);
  const current = () =>
    context.workspaceState?.get('bloom.platform') ??
    vscode.workspace.getConfiguration('bloom').get('platform') ??
    'all';
  const show = () => {
    const platform = PLATFORMS.find((p) => p.id === current()) ?? PLATFORMS[0];
    item.text = `$(${platform.icon}) ${platform.id === 'all' ? 'All' : platform.label}`;
    item.tooltip = `Bloom checks for: ${platform.label} (${platform.detail}). Click to change.`;
    item.show();
  };
  // The server starts with it.
  const options = state.initializationOptions?.bind(state);
  state.initializationOptions = () => ({
    ...(options?.() ?? {}),
    platform: current() === 'all' ? null : current(),
  });
  state.platform = current;
  context.subscriptions.push(
    vscode.commands.registerCommand('bloom.platform.choose', async (chosen) => {
      const id =
        typeof chosen === 'string'
          ? chosen
          : (
              await vscode.window.showQuickPick(
                PLATFORMS.map((p) => ({
                  label: `$(${p.icon}) ${p.label}`,
                  description: p.id === current() ? 'current' : '',
                  detail: p.detail,
                  id: p.id,
                })),
                { placeHolder: 'The platform Bloom checks for' },
              )
            )?.id;
      if (!id) return;
      await context.workspaceState?.update('bloom.platform', id);
      state.connection?.notify('bloom/setPlatform', { platform: id === 'all' ? null : id });
      show();
    }),
  );
  show();
}

module.exports = { activate, PLATFORMS };
