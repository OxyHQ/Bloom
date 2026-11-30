/**
 * The feature families, loaded as an app that imports the root loads them:
 * the cases build their trees from the views' own modules (`../src/primitives`,
 * `../src/render`), and parity compares what each draws, not what imports it.
 * src/__tests__/families.test.tsx holds a view without its family to its throw.
 */
import '../../src/motion/feature';
import '../../src/controls/overlays';
import '../../src/platform/confirmation-feature';
