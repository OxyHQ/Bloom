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
