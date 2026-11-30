/**
 * The feature families' absence, as the core renderer reports it: a node that
 * chains a modifier a family draws (`MODIFIER_FAMILY`), drawn while the family
 * is not loaded, throws in every environment, naming the import. bloomc
 * imports the family into every module that chains one, and the root loads
 * every family, so only a module that imports `/core` alone can meet it.
 */
import { MODIFIER_FAMILY } from './generated/spec.generated';
import type { Modifier } from './node';

/**
 * The family a feature-drawn modifier of `modifiers` needs, as its error names
 * it: the first one chained, else what a node plays under an animation above it.
 */
export function familyNeed(
  modifiers: readonly Modifier[],
  family: string,
  otherwise: string,
): string {
  const kind = modifiers.find((modifier) => MODIFIER_FAMILY[modifier.kind] === family)?.kind;
  return kind === undefined ? otherwise : `\`.${kind}()\``;
}

/** The error a feature family's absence throws: what needs it, and the import that loads it. */
export function familyMissing(what: string, family: string): Error {
  return new Error(
    `bloom-language: ${what} needs \`import '@oxy.so/bloom-language/${family}'\` (or the root, \`@oxy.so/bloom-language\`), which draws it`,
  );
}
