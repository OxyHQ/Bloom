// `SecretVault.bloom`'s store on the web (`extern module "./secret-vault"`): the runtime's (`runtime/web/src/secret-vault.ts`), which a
// module that runs in a worker (`@worker extern module`) imports as `@oxy.so/bloom-language/dom/secret-vault`, so a value it opens
// there never reaches the page's thread.
export {
  secretVaultDelete,
  secretVaultGet,
  secretVaultKeys,
  secretVaultPut,
  secretVaultWipe,
} from '@oxy.so/bloom-language/dom';
