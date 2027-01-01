import { Store } from '../index';
import { sqlitePersister } from '../sqlite';
import { User } from './fixtures';
import { openTestDatabase, resetFiles } from './support/sqlite';

afterEach(resetFiles);

function gate() {
  let release!: () => void;
  const wait = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { wait, release };
}

const nextTurn = () => new Promise<void>((resolve) => setImmediate(resolve));
const options = { versions: {}, keep: [], maxAgeMs: 60_000 };

it('joins concurrent close requests, including destroy, until the file is closed', async () => {
  const db = openTestDatabase();
  const finish = gate();
  const close = db.closeAsync;
  const events: string[] = [];
  db.closeAsync = async () => {
    events.push('start');
    await finish.wait;
    await close();
    events.push('closed');
  };
  const persister = sqlitePersister(
    () => db,
    async () => {
      events.push('removed');
    },
  );
  await persister.open(options);
  const first = persister.close();
  const second = persister.close();
  await nextTurn();
  const deletion = persister.destroy();
  await nextTurn();
  finish.release();
  await Promise.all([first, second, deletion]);
  expect(events).toEqual(['start', 'closed', 'removed']);
});

it('lets a pending native read finish when the provider closes its old store', async () => {
  const db = openTestDatabase();
  const store = new Store({ persister: sqlitePersister(() => db) });
  await store.ready();
  const started = gate();
  const finish = gate();
  const read = db.getAllAsync;
  db.getAllAsync = async <T>(sql: string, ...params: Array<string | number | null>) => {
    started.release();
    await finish.wait;
    if (db.closed) throw new Error('Access to closed resource');
    return read<T>(sql, ...params);
  };
  const loading = store.hydrate(User.definition, ['public']);
  await started.wait;
  const closing = store.close();
  await nextTurn();
  finish.release();
  await Promise.all([loading, closing]);
  expect(db.closed).toBe(true);
});

it('waits for a failing transaction without hiding its error', async () => {
  const db = openTestDatabase();
  const persister = sqlitePersister(() => db);
  await persister.open(options);
  const started = gate();
  const finish = gate();
  const failure = new Error('write failed');
  db.withTransactionAsync = async () => {
    started.release();
    await finish.wait;
    if (db.closed) throw new Error('Access to closed resource');
    throw failure;
  };
  const write = persister.write({
    records: [{ type: 'user', id: '1', json: '{}' }],
    lists: [],
  });
  await started.wait;
  const closing = persister.close();
  await nextTurn();
  finish.release();
  await Promise.all([expect(write).rejects.toBe(failure), closing]);
  expect(db.closed).toBe(true);
});

it('opens a fresh handle for a new request during native close', async () => {
  const first = openTestDatabase();
  const second = openTestDatabase();
  const finish = gate();
  const close = first.closeAsync;
  first.closeAsync = async () => {
    await finish.wait;
    await close();
  };
  const open = jest.fn(() => second).mockReturnValueOnce(first);
  const persister = sqlitePersister(open);
  await persister.open(options);
  const closing = persister.close();
  const opening = persister.open(options);
  await nextTurn();
  expect(open).toHaveBeenCalledTimes(1);
  expect(persister.openNow?.(options)).toBe(false);
  finish.release();
  await Promise.all([closing, opening]);
  expect(first.closed).toBe(true);
  expect(second.closed).toBe(false);
  expect(open).toHaveBeenCalledTimes(2);
  await persister.close();
  expect(second.closed).toBe(true);
});
