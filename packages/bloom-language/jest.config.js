/** @type {import('jest').Config} */
const support = `${__dirname}/src/__tests__/support`;
module.exports = {
  testEnvironment: 'node',
  transform: {
    // The colour engine's and the Markdown parsers' bundles (`*.generated.js`) are ES modules.
    '(paint-engine|markdown-parser)\\.generated\\.js$': [
      'ts-jest',
      {
        tsconfig: { allowJs: true, module: 'commonjs', esModuleInterop: true, skipLibCheck: true },
        diagnostics: false,
      },
    ],
    '^.+\\.tsx?$': [
      'ts-jest',
      {
        tsconfig: {
          jsx: 'react-jsx',
          module: 'commonjs',
          esModuleInterop: true,
          strict: true,
          noUncheckedIndexedAccess: true,
          skipLibCheck: true,
        },
        diagnostics: { ignoreCodes: ['TS151001'] },
      },
    ],
  },
  // The renderer is tested against React Native as plain host names, and
  // Bloom's token tables are read from Bloom's own source (not copies), so a
  // token suite fails when a Bloom rung moves. Bloom's components are named
  // stand-ins: what reaches them is the prop contract under test.
  moduleNameMapper: {
    '^@oxy.so/bloom/lens$': `${__dirname}/../../src/lens/index.ts`,
    '\\.(woff2?|ttf|otf|eot)$': `${__dirname}/../../__mocks__/font-asset.ts`,
    '^react-native$': `${support}/react-native.ts`,
    // The repository's own stand-in: a real context, null where no provider is.
    '^react-native-safe-area-context$': `${__dirname}/../../__mocks__/react-native-safe-area-context.ts`,
    '^@oxy.so/bloom/dom-paints$': `${__dirname}/../../src/dom-paints/index.ts`,
    '^@oxy.so/bloom/styles$': `${support}/bloom-styles.ts`,
    '^@oxy.so/bloom/typography$': `${support}/bloom-typography.ts`,
    '^@oxy.so/bloom/icons/shared$': `${support}/bloom-icons.ts`,
    // Any glyph's own subpath (`icons/RiMenuLine`, `icons/MenuIcon`, `icons/SiSubstack`).
    '^@oxy.so/bloom/icons/[A-Z][A-Za-z0-9]+$': `${support}/bloom-icon-modules.ts`,
    '^@oxy.so/bloom/avatar$': `${support}/bloom-avatar.ts`,
    '^@oxy.so/bloom/hooks$': `${support}/bloom-hooks.ts`,
    '^@oxy.so/bloom/shapes$': `${support}/bloom-shapes.ts`,
    '^@oxy.so/bloom/design-tokens$': `${support}/bloom-design-tokens.ts`,
    '^@oxy.so/bloom/theme$': `${support}/bloom-theme.ts`,
    '^@oxy.so/bloom/app-shell/hooks$': `${support}/bloom-app-shell-hooks.ts`,
    '^@oxy.so/bloom/(blur|button|engagement-bar|image|surface|fab|top-toolbar|bottom-bar|dropdown-menu|aspect-ratio|concentric|divider|fill|grid|avatar-group|badge|chat-indicators|icon-circle|loading|skeleton|subtle-hover|sidebar|rail|bottom-toolbar|command|settings-modal|settings-modal/rows|settings-modal/fields|layout)$': `${support}/bloom-components.ts`,
    '^@oxy.so/bloom/(input-otp|color-swatch-picker|animated-check|context-menu|collapsible|drop-zone|media-inset-border|fact-strip|sortable-media|choice-list|video-playback|hover-card|expandable-text|category-bar|menubar|composition-bar|phone-input|media-flight|avatar-flight|input-group|notification|link-preview|social-button|zoomable-media-gallery|data-table|sortable-chip-row|viewport|date-picker|rating|stat-bar|table|list|carousel|markdown|slider|accordion|code|stepper|tooltip|breadcrumb|activity-heatmap|tag-field|file-upload|video-view)$': `${support}/bloom-controls.ts`,
    '^@oxy.so/bloom/(text-field|textarea|field|label|switch|checkbox|radio|segmented-control|select|search)$': `${support}/bloom-inputs.ts`,
    '^@oxy.so/bloom/(card|item|grouped-section|chip|empty-state|admonition|tabs|kbd|error-boundary)$': `${support}/bloom-containers.ts`,
    '^@oxy.so/bloom/(app-shell|screen|dialog|tab-pager|tab-pager/expo-router|panel-routing/expo-router|bottom-sheet)$': `${support}/bloom-router.ts`,
    '^@oxy.so/bloom/(alert-dialog|connection-status|popover|toast)$': `${support}/bloom-overlays.ts`,
    '^@oxy.so/bloom/(portal|overlay)$': `${support}/bloom-portal.ts`,
    '^@oxy.so/bloom/(agent-avatar|chat-composer|chart-cards|composer-panel|ai-chat|stat-cards|media-controls|agent-limits-card|usage-card|agent-thinking|agent-progress|agent-log|composer-loader|conversation-sidebar|questionnaire|chat-screen|chat-list|message-media|listing-details|map-marker|media-header|media-shelf|subscription-plans|trust-badge|user-hover-card|card-form|checkout-sheet|stay-filters|stay-search|tenancy|eviction|place-reviews|call-ui|chat-people|message-bubble|map-attribution|map-controls|location-puck|navigation-banner|place-card|place-details|place-list|directions|place-picker|mail-compose|mail-thread|note-editor|booking|home-search|listing-actions|listing-card|listing-editor|offering-badge|property-insights|project-board|activity-feed|order-status|lockup|ambient-photo|calendar|task-list|web-search|voice|agent-creator|agent-reply|ai-profile-card|multi-agent-chat|multi-agent-chat/selected-agent-preview|agent-chat|route-stops|connection-dots|outline-nav|pagination|progressive-blur|address|payment-method|price-breakdown|payment-status|important-alerts-card|patient-info-card|cart-panel|menu-item|row-actions|swipe-row|theme-toggle)$': `${support}/bloom-products.ts`,
    // Optional native modules: absent unless a test mocks one in.
    '^(expo|expo-blur|expo-glass-effect|expo-router|@expo/ui/swift-ui/modifiers)$': `${support}/absent/$1.ts`,
    '^@expo/ui/swift-ui$': `${support}/absent/@expo/ui/swift-ui/index.ts`,
    '^expo-router/(native-tabs|react-navigation)$': `${support}/absent/expo-router-$1.ts`,
    '^@oxy.so/bloom/motion$': `${support}/bloom-motion.ts`,
    '^@oxy.so/bloom/sticker$': `${support}/bloom-runtime.ts`,
    '^react-native-reanimated$': `${support}/react-native-reanimated.ts`,
    '^react-native-gesture-handler$': `${support}/react-native-gesture-handler.ts`,
    '^react$': require.resolve('react'),
    '^react/(.*)$': `${require('node:path').dirname(require.resolve('react/package.json'))}/$1`,
  },
  // A platform file resolves as iOS's (the stand-in Platform.OS); a test of
  // another platform's file imports it by its full name.
  moduleFileExtensions: ['ios.tsx', 'ios.ts', 'tsx', 'ts', 'js', 'json'],
  rootDir: __dirname,
  testMatch: ['<rootDir>/src/**/__tests__/**/*.test.ts?(x)'],
};
