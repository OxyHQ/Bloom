// A module that runs in a worker of its own (`@worker extern module "./engine" { … }`): the page's side (`workerModule`) and the
// worker's (`serveWorkerModule`). The compiler lowers each function of such a module to `call("name", arguments…)` on the module
// `bloom-worker:<path>`, which each web build makes from `workerModule` and the URL of the module's own worker script (`bloom build
// web` bundles the script on its own, `bloom dev web` serves it, `bloom test` runs it in a Bun worker); that script imports the
// module and hands it to `serveWorkerModule`.
//
// What the module holds (a wasm engine's memory, the keys it opens from a `SecretVault`, `secret-vault.ts`, what it seals under an
// `IsolatedKey`, `isolated-key.ts`) stays in the worker:
// the page only sends arguments and receives answers, by structured clone. The worker starts at the first call, so a page that never
// calls the module never loads it; one worker serves every call of the page, concurrently, as the module's own functions would run
// on the page.
//
// A worker opens the page's vaults (`SecretVault`, the same IndexedDB). Where there is no IndexedDB (`bloom test` in Bun), the
// worker's vault records (and its isolated keys) are the page's, asked for across (`PageRecords`), so a test sees one vault as a
// browser does, and a key outlives the worker that made it.

import {
  installSecretVaultRecords,
  type SealedRecord,
  type SealedRecords,
  secretVaultRecords,
} from './secret-vault';

/** A call to the worker: its number, the module's function and its arguments. */
interface WorkerCall {
  readonly id: number;
  readonly name: string;
  readonly args: readonly unknown[];
}

/**
 * The worker's answer to call `id`: its value, or what it threw. An `Error` crosses as its name and message (`error`); any other
 * thrown value (a Bloom error: a fieldless enum's case is its name, a struct a plain object of its fields) crosses as itself
 * (`thrown`), so the page's `catch let e as T` and `catch T.case` match it as they would on the page.
 */
type WorkerAnswer =
  | { readonly id: number; readonly value: unknown }
  | { readonly id: number; readonly error: { readonly name: string; readonly message: string } }
  | { readonly id: number; readonly thrown: unknown };

/** What crosses back of a thrown value: its name and message (an `Error`'s own fields do not survive structured cloning whole). */
interface Described {
  readonly name: string;
  readonly message: string;
}

/** The operations of the vault's records (`SealedRecords`) the worker asks the page for. */
const RECORD_OPS = [
  'wrappingKey',
  'keepWrappingKey',
  'get',
  'put',
  'delete',
  'keys',
  'wipe',
  'isolatedKey',
  'keepIsolatedKey',
  'dropIsolatedKey',
] as const;
type RecordOp = (typeof RECORD_OPS)[number];

/** The worker asking the page's vault records (`PageRecords`): its number, the operation and its arguments. */
interface RecordsCall {
  readonly records: number;
  readonly op: RecordOp;
  readonly args: readonly unknown[];
}

/** The page's answer to a `RecordsCall`. */
type RecordsAnswer =
  | { readonly records: number; readonly value: unknown }
  | { readonly records: number; readonly error: Described };

/** A Worker as the platforms have it: Bun's and Node's also let a call in flight alone keep the process running (`ref`). */
type ModuleWorker = Worker & { ref?: () => void; unref?: () => void };

interface Pending {
  readonly resolve: (value: unknown) => void;
  readonly reject: (error: Error) => void;
}

/** The error an answer names, as it was thrown (its `name` and `message`). */
function errorOf(error: Described): Error {
  const failure = new Error(error.message);
  failure.name = error.name;
  return failure;
}

/**
 * The page's side of the module whose worker script is at `url`: `call(name, …args)` runs the module's function `name` with `args`
 * in the worker and answers what it returns, or rejects with what it throws. The worker starts at the first call. A worker that
 * fails (its script does not load, or it dies) rejects every call in flight, and the next call starts a new one.
 */
export function workerModule(
  url: string,
): (name: string, ...args: readonly unknown[]) => Promise<unknown> {
  let worker: ModuleWorker | undefined;
  let next = 1;
  const pending = new Map<number, Pending>();

  function fail(started: ModuleWorker, error: Error): void {
    if (worker !== started) return;
    worker = undefined;
    started.terminate();
    const calls = [...pending.values()];
    pending.clear();
    for (const call of calls) call.reject(error);
  }

  function start(): ModuleWorker {
    const started = new Worker(url, { type: 'module' }) as ModuleWorker;
    started.unref?.();
    started.onmessage = (event: MessageEvent<WorkerAnswer | RecordsCall>) => {
      const answer = event.data;
      if ('records' in answer) {
        answerRecords(started, answer);
        return;
      }
      const call = pending.get(answer.id);
      if (!call) return;
      pending.delete(answer.id);
      if (pending.size === 0) started.unref?.();
      if ('thrown' in answer) call.reject(answer.thrown as Error);
      else if ('error' in answer) call.reject(errorOf(answer.error));
      else call.resolve(answer.value);
    };
    started.onerror = (event: ErrorEvent) => {
      event.preventDefault?.();
      fail(
        started,
        new Error(`the worker of ${url} failed: ${event.message || 'it did not start'}`),
      );
    };
    started.onmessageerror = () =>
      fail(started, new Error(`the worker of ${url} sent an answer that could not be read`));
    return started;
  }

  return (name, ...args) =>
    new Promise((resolve, reject) => {
      worker ??= start();
      const id = next++;
      pending.set(id, { resolve, reject });
      worker.ref?.();
      try {
        worker.postMessage({ id, name, args } satisfies WorkerCall);
      } catch (error) {
        // An argument that cannot cross (`DataCloneError`): only this call fails.
        pending.delete(id);
        if (pending.size === 0) worker.unref?.();
        reject(error instanceof Error ? error : new Error(String(error)));
      }
    });
}

/** The page answering the worker's `PageRecords` with its own vault records. */
function answerRecords(worker: ModuleWorker, call: RecordsCall): void {
  const records = secretVaultRecords() as unknown as Record<
    RecordOp,
    (...args: readonly unknown[]) => Promise<unknown>
  >;
  const op = RECORD_OPS.includes(call.op) ? records[call.op] : undefined;
  const reply = (answer: RecordsAnswer) => worker.postMessage(answer);
  if (!op) {
    reply({
      records: call.records,
      error: { name: 'Error', message: `${call.op}: not a vault operation` },
    });
    return;
  }
  op.apply(records, [...call.args]).then(
    (value) => reply({ records: call.records, value }),
    (error: unknown) => reply({ records: call.records, error: described(error) }),
  );
}

/** The worker's global scope, as much of it as serving needs. */
interface WorkerScope {
  onmessage: ((event: MessageEvent<WorkerCall | RecordsAnswer>) => void) | null;
  postMessage(message: WorkerAnswer | RecordsCall): void;
}

function described(error: unknown): Described {
  if (error instanceof Error) return { name: error.name, message: error.message };
  return { name: 'Error', message: String(error) };
}

/** The page's vault records, asked for from the worker: a worker with no IndexedDB of its own (Bun's, in `bloom test`). */
class PageRecords implements SealedRecords {
  private next = 1;
  private readonly waiting = new Map<number, Pending>();

  private readonly scope: WorkerScope;

  constructor(scope: WorkerScope) {
    this.scope = scope;
  }

  /** The page's answer to one of this worker's asks. */
  answer(answer: RecordsAnswer): void {
    const ask = this.waiting.get(answer.records);
    if (!ask) return;
    this.waiting.delete(answer.records);
    if ('error' in answer) ask.reject(errorOf(answer.error));
    else ask.resolve(answer.value);
  }

  private ask<T>(op: RecordOp, ...args: readonly unknown[]): Promise<T> {
    return new Promise((resolve, reject) => {
      const records = this.next++;
      this.waiting.set(records, { resolve: resolve as (value: unknown) => void, reject });
      this.scope.postMessage({ records, op, args });
    });
  }

  wrappingKey(vault: string): Promise<CryptoKey | undefined> {
    return this.ask('wrappingKey', vault);
  }
  keepWrappingKey(vault: string, key: CryptoKey): Promise<CryptoKey> {
    return this.ask('keepWrappingKey', vault, key);
  }
  get(vault: string, name: string): Promise<SealedRecord | undefined> {
    return this.ask('get', vault, name);
  }
  put(vault: string, name: string, record: SealedRecord): Promise<void> {
    return this.ask('put', vault, name, record);
  }
  delete(vault: string, name: string): Promise<void> {
    return this.ask('delete', vault, name);
  }
  keys(vault: string): Promise<string[]> {
    return this.ask('keys', vault);
  }
  wipe(vault: string): Promise<void> {
    return this.ask('wipe', vault);
  }
  isolatedKey(name: string): Promise<CryptoKey | undefined> {
    return this.ask('isolatedKey', name);
  }
  keepIsolatedKey(name: string, key: CryptoKey): Promise<CryptoKey> {
    return this.ask('keepIsolatedKey', name, key);
  }
  dropIsolatedKey(name: string): Promise<void> {
    return this.ask('dropIsolatedKey', name);
  }
}

/**
 * The worker's side: answers each call of `workerModule` with `module`'s function of that name. Called once, by the worker script
 * the build makes for the module.
 */
export function serveWorkerModule(module: Readonly<Record<string, unknown>>): void {
  const scope = globalThis as unknown as WorkerScope;
  const page = (globalThis as { indexedDB?: unknown }).indexedDB
    ? undefined
    : new PageRecords(scope);
  if (page) installSecretVaultRecords(page);
  scope.onmessage = async (event) => {
    const message = event.data;
    if ('records' in message) {
      page?.answer(message);
      return;
    }
    const { id, name, args } = message;
    const fn = module[name];
    try {
      if (typeof fn !== 'function')
        throw new Error(`${name}: not a function of the worker's module`);
      const value = await (fn as (...args: readonly unknown[]) => unknown)(...args);
      scope.postMessage({ id, value });
    } catch (error) {
      if (error instanceof Error || error === null || error === undefined) {
        scope.postMessage({ id, error: described(error) });
        return;
      }
      try {
        // A Bloom error value crosses as itself; one that cannot be cloned (a function, a class instance with one) as a description.
        scope.postMessage({ id, thrown: error });
      } catch {
        scope.postMessage({ id, error: described(error) });
      }
    }
  };
}
