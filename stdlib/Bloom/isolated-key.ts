// `IsolatedKey.bloom`'s store on the web (`extern module "./isolated-key"`): the runtime's (`runtime/web/src/isolated-key.ts`), which a
// module that runs in a worker (`@worker extern module`) imports as `@oxy.so/bloom-language/dom/isolated-key`, so what it seals
// there never reaches the page's thread.
export {
  isolatedKeyCreate,
  isolatedKeyDelete,
  isolatedKeyImport,
  isolatedKeyOpen,
  isolatedKeySeal,
  isolatedKeyState,
} from '@oxy.so/bloom-language/dom';
