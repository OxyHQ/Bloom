/**
 * `@oxy.so/bloom-language/text`: Bloom's strings, counted in characters (extended grapheme
 * clusters, as Swift's are), and the keys of its hashable collections. It loads no UI: the
 * standard library's string helpers are this entry, so an app carries one graphemes table.
 * The root re-exports it.
 */
export {
  characterBoundaries,
  characterCount,
  characterOffset,
  characters,
  characterSlice,
  hashKey,
  KeyedMap,
  KeyedSet,
  utf16Offset,
} from '../text';
