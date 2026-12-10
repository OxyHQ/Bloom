// `results.map((u, i) => …)` of a destructured TS hook's list (no binding to type): JS's own
// `map` with its index, `results.map { u, index in … }`, not Bloom's `enumerated()`.
import { Text, VStack, view } from '@oxy.so/bloom-language';
import { usePeopleSearch } from './people-search';

export const People = view(function People() {
  const { results } = usePeopleSearch();
  const labels = results.map((u, index) => `${index + 1}. ${u.name}`);
  return VStack(Text(labels.join(', ')));
});
