/**
 * @jest-environment node
 *
 * A persisted `@Model`'s index across launches (Devin on #1016): the first insert of a launch
 * reads the stored index before changing it, so the records of the last launch stay listed.
 */
import type {
  PersistBatch,
  Persister,
  StoredList,
  StoredRecord,
} from '../../stdlib/Bloom/data/persist';
import { setActiveStore } from '../../stdlib/Bloom/data/root';
import { Store } from '../../stdlib/Bloom/data/store';

import { modelAll, modelInsert, modelRegister } from '../../stdlib/Bloom/models';

/** A copy kept in memory: what one launch wrote, the next reads. */
function memoryPersister(): Persister {
  const records = new Map<string, string>();
  const lists = new Map<string, { ids: readonly string[]; json: string }>();
  return {
    async open() {},
    async readRecords(type, ids): Promise<ReadonlyArray<StoredRecord>> {
      return ids.flatMap((id) => {
        const json = records.get(`${type}/${id}`);
        return json === undefined ? [] : [{ id, json }];
      });
    },
    async readList(type, key, recordType): Promise<StoredList | null> {
      const stored = lists.get(`${type}/${key}`);
      if (!stored) return null;
      return { ...stored, records: await this.readRecords(recordType, stored.ids) };
    },
    async write(batch: PersistBatch) {
      for (const r of batch.records) {
        if (r.json === null) records.delete(`${r.type}/${r.id}`);
        else records.set(`${r.type}/${r.id}`, r.json);
      }
      for (const l of batch.lists) {
        if (l.ids === null || l.json === null) lists.delete(`${l.type}/${l.key}`);
        else lists.set(`${l.type}/${l.key}`, { ids: l.ids, json: l.json });
      }
    },
    async close() {},
    async destroy() {
      records.clear();
      lists.clear();
    },
  };
}

type Tag = { name: string };

it("a launch's first insert keeps the last launch's records listed", async () => {
  const persister = memoryPersister();
  const tags = modelRegister<Tag>('PersistedTag', 'name', true);

  const first = new Store({ persister });
  setActiveStore(first);
  modelInsert(tags, [{ name: 'a' }]);
  await new Promise((r) => setTimeout(r, 0));
  await first.flush();

  // The next launch: a new store over the same copy, the index not read yet.
  const second = new Store({ persister });
  setActiveStore(second);
  modelInsert(tags, [{ name: 'b' }]);
  for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0));
  expect(modelAll(tags).map((t) => t.name)).toEqual(['a', 'b']);
  await second.flush();
  setActiveStore(undefined);
});
