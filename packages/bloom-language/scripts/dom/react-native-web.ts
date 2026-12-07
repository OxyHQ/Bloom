// `bun --preload` for `generate.ts`: Bloom's modules import `react-native`, which on the web is
// react-native-web, as Metro's and every web bundler's alias makes it.
import { plugin } from 'bun';

plugin({
  name: 'react-native-web',
  setup(build) {
    build.onLoad({ filter: /node_modules\/react-native\/index\.js$/ }, () => ({
      contents:
        'export * from "react-native-web";\nexport const TurboModuleRegistry = { get: () => null, getEnforcing: () => null };\nexport const requireNativeComponent = () => null;\nexport const codegenNativeComponent = () => null;\nexport const codegenNativeCommands = () => ({});\n',
      loader: 'js',
    }));
  },
});

// React Native's build-time global, as a production web export defines it.
(globalThis as { __DEV__?: boolean }).__DEV__ = false;
// The browser's frame clock, which Reanimated's worklets runtime asks for when it loads (the motion tokens' closed forms
// are read from `motion/spec.ts`, which imports it): a timer stands in where there is no window.
(globalThis as { requestAnimationFrame?: unknown }).requestAnimationFrame ??= (
  callback: (time: number) => void,
) => setTimeout(() => callback(Date.now()), 0);
