// A generic TS hook's type argument: its declared result `CatalogSearch<T>` types the binding,
// with `T` substituted, and the type is imported from the hook's module.
import { Text, VStack, view } from '@oxy.so/bloom-language';
import { useCatalogSearch } from './catalog-search';

interface Song {
  id: string;
  title: string;
}

export const SongResults = view(function SongResults(props: { query: string }) {
  const search = useCatalogSearch<Song>(props.query);
  return VStack(search.results.map((song) => Text(song.title).id(song.id)));
});
