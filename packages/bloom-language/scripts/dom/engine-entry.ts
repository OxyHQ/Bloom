// What the standalone DOM runtime takes of Bloom's colour and paint engine to draw a view in a preset or a seed of its
// own (`theme.ts`): the very module the React host reads (`@oxy.so/bloom/dom-paints`), which `generate.ts` bundles whole
// into `paint-engine.generated.js`, so the page's stylesheet and a scope's are one engine's.
export * from '../../../../src/dom-paints/index';
