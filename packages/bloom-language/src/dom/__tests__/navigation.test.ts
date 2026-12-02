/**
 * @jest-environment jsdom
 */
// `navigate(…)` as a value (§9): a press takes it like a handler, and called it goes there now,
// through the app's router (`setNavigator`), else the renderer's own, else the location.
import { $navigate, Button, m$onPress, mount, Navigation, setNavigator } from '../index';
import { Navigation as ReactNavigation } from '../../node';

afterEach(() => {
  setNavigator(undefined);
});

const navigate = (href: string, params?: Readonly<Record<string, string | number>>) =>
  new Navigation(href, params);

describe('navigate(…)', () => {
  test('is a function carrying its place, and still a Navigation', () => {
    const to = navigate('/p/[id]', { id: 7 });
    expect(typeof to).toBe('function');
    expect(to).toBeInstanceOf(Navigation);
    expect(to).toBeInstanceOf(Function);
    expect(to.href).toBe('/p/[id]');
    expect(to.params).toEqual({ id: 7 });
    // The React path's Navigation is this one: a press there tells it apart from a handler.
    expect(ReactNavigation).toBe(Navigation);
  });

  test('called, goes through the app router, else the renderer one', () => {
    const renderer = jest.fn();
    const app = jest.fn();
    new Navigation('/t/[name]', { name: 'bloom' }, renderer)();
    expect(renderer).toHaveBeenCalledWith('/t/[name]', { name: 'bloom' });
    const previous = setNavigator(app);
    expect(previous).toBeUndefined();
    new Navigation('/', undefined, renderer)();
    expect(app).toHaveBeenCalledWith('/', undefined);
    expect(renderer).toHaveBeenCalledTimes(1);
  });

  test('the app router is shared by every copy of the module', () => {
    const app = jest.fn();
    setNavigator(app);
    let other: typeof import('../navigation') | undefined;
    jest.isolateModules(() => {
      other = jest.requireActual('../navigation');
    });
    if (other) new other.Navigation('/x', undefined)();
    expect(app).toHaveBeenCalledWith('/x', undefined);
  });

  test('pressed on the DOM, goes there', () => {
    const app = jest.fn();
    setNavigator(app);
    const root = document.createElement('div');
    document.body.appendChild(root);
    mount(
      () =>
        m$onPress(
          Button('Home'),
          $navigate(() => ['/home'] as const),
        ),
      root,
    );
    // Drawing it is not going there: a Navigation is no getter.
    expect(app).not.toHaveBeenCalled();
    (root.querySelector('button') as HTMLButtonElement).click();
    expect(app).toHaveBeenCalledTimes(1);
    expect(app).toHaveBeenCalledWith('/home', undefined);
  });
});
