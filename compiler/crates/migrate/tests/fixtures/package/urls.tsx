// A caught `new URL(s)`: Swift's `guard let u = URL(string: s)`, the catch its else, and the JS
// URL's `hostname` and `pathname` the standard library's `host` and `path`.
import { Text } from '@oxy.so/bloom-language';

export const Label = () => Text('x');

export function appPath(href: string, base: string): string | null {
  try {
    const target = new URL(href);
    const home = new URL(base);
    if (target.hostname !== home.hostname) return null;
    return target.pathname || '/';
  } catch {
    return null;
  }
}
