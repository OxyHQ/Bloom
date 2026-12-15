/**
 * @jest-environment jsdom
 */
import { $switch, insert } from '../../runtime/web/src/core';
import { $task, effect, onCleanup, root } from '../../runtime/web/src/reactive';
import {
  $devState,
  $devView,
  applyUpdate,
  instanceOf,
  viewsOf,
  viewTree,
} from '../crates/bloomc/src/dom/dev/dev';

// Include both the task microtask and all the reactive updates it enqueues.
const settled = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

test('a child edit keeps the loaded branch, its local state and the parent task', async () => {
  let loads = 0;
  let active = 0;
  const shelf = (title: string) =>
    $devView('Shelf', 'Library/Shelf.bloom:2:1', () => {
      const heading = document.createElement('h2');
      heading.textContent = title;
      return heading;
    });
  const Shelf = shelf('Related');
  const register = (label: string) => {
    const Details = $devView('Details', 'App/Details.bloom:1:1', () => {
      active++;
      onCleanup(() => active--);
      const [count, set] = $devState('count:number', 0);
      const button = document.createElement('button');
      effect(() => {
        button.textContent = label + count();
      });
      button.onclick = () => set(count() + 1);
      const body = document.createElement('article');
      body.append(button, Shelf() as Element);
      return body;
    });
    return $devView('Page', 'App/Details.bloom:12:1', () => {
      const [ready, set] = $devState('ready:boolean', false);
      const page = document.createElement('main');
      insert(
        page,
        $switch(() => (ready() ? 0 : 1), [() => Details() as Element, () => null]),
      );
      $task(
        async () => {
          loads++;
          set(false);
          await Promise.resolve();
          set(true);
        },
        () => ['same-id'],
      );
      return page;
    });
  };
  const Page = register('A');
  const dispose = root((stop) => {
    document.body.append(Page() as Element);
    return stop;
  });
  await settled();
  const page = document.querySelector('main');
  document.querySelector('button')?.click();
  await settled();
  expect(page?.textContent).toBe('A1Related');
  register('B');
  expect(applyUpdate(['Details'])).toEqual({ ok: true, rebuilt: 1 });
  await settled();
  expect(document.querySelector('main')).toBe(page);
  expect(page?.textContent).toBe('B1Related');
  shelf('More');
  expect(applyUpdate(['Shelf'])).toEqual({ ok: true, rebuilt: 1 });
  await settled();
  expect(page?.textContent).toBe('B1More');
  expect(loads).toBe(1);
  expect(active).toBe(1);
  dispose();
  expect(active).toBe(0);
  expect(viewTree()).toEqual([]);
  document.body.replaceChildren();
});

test('a removed state is forgotten even when its name and type come back', () => {
  const register = (hasCount: boolean) =>
    $devView('Counter', 'App/Counter.bloom:1:1', () => {
      const button = document.createElement('button');
      if (hasCount) {
        const [count, set] = $devState('count:number', 0);
        button.textContent = String(count());
        button.onclick = () => set(1);
      }
      return button;
    });
  const Counter = register(true);
  const dispose = root((stop) => {
    document.body.append(Counter() as Element);
    return stop;
  });
  document.querySelector('button')?.click();
  expect(viewTree()[0]?.state).toEqual([['count', 1]]);
  register(false);
  expect(applyUpdate()).toEqual({ ok: true, rebuilt: 1 });
  expect(viewTree()[0]?.state).toEqual([]);
  register(true);
  expect(applyUpdate()).toEqual({ ok: true, rebuilt: 1 });
  expect(viewTree()[0]?.state).toEqual([['count', 0]]);
  dispose();
  document.body.replaceChildren();
});

test('reading the inspector never mounts a lazy view prop or starts another load', async () => {
  let loads = 0;
  const neverDrawn = jest.fn();
  const register = (label: string) =>
    $devView('Preview', 'Views/Preview.bloom:1:1', () => {
      const content = document.createElement('article');
      content.textContent = label;
      return content;
    });
  const Preview = register('A');
  const Screen = $devView('Screen', 'Views/Screen.bloom:1:1', () => {
    const page = document.createElement('main');
    const [ready, set] = $devState('ready:boolean', false);
    insert(
      page,
      $switch(() => (ready() ? 0 : 1), [() => Preview() as Element, () => null]),
    );
    $task(async () => {
      loads++;
      await Promise.resolve();
      set(true);
    });
    return page;
  });
  const Shell = $devView(
    'Shell',
    'Views/Shell.bloom:1:1',
    (props: { main: Element; other: unknown }) => {
      const shell = document.createElement('section');
      shell.append(props.main);
      return shell;
    },
  );
  const dispose = root((stop) => {
    // View arguments and trailing builders are emitted as JavaScript getters.
    document.body.append(
      Shell({
        get main() {
          return Screen() as Element;
        },
        get other() {
          return neverDrawn();
        },
      }) as Element,
    );
    return stop;
  });
  await settled();
  const [visible] = viewsOf(document.querySelector('article'));
  expect(visible?.entry.instances.size).toBe(1);
  viewTree();
  instanceOf(document.querySelector('section'));
  await settled();
  expect(visible?.entry.instances.size).toBe(1);
  expect(loads).toBe(1);
  expect(neverDrawn).not.toHaveBeenCalled();
  register('B');
  expect(applyUpdate(['Preview'])).toEqual({ ok: true, rebuilt: 1 });
  expect(document.querySelector('article')?.textContent).toBe('B');
  dispose();
  expect(viewTree()).toEqual([]);
  document.body.replaceChildren();
});
