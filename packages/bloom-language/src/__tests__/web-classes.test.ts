import { createHash } from 'node:crypto';

import { WEB_CLASS_DIGEST, WEB_SHEET_DIGEST } from '../generated/web-sheet.generated';
import * as native from '../web-classes.native';
import { GEOMETRY_VAR, webClass, webClasses, webSheet } from '../web-classes';

const sha256 = (text: string) => createHash('sha256').update(text).digest('hex');

describe('the web classes', () => {
  // generate.mjs writes the digests from react-native-web's compiler output, before compacting it.
  it('expand to the sheet react-native-web compiled, character for character', () => {
    expect(sha256(webSheet())).toBe(WEB_SHEET_DIGEST);
  });

  it('expand to the class table the generator named', () => {
    const lines = [...webClasses()]
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([key, name]) => `${key}=${name}`);
    expect(sha256(lines.join('\n'))).toBe(WEB_CLASS_DIGEST);
  });

  it('name a key the sheet has, and nothing for one it has not', () => {
    const name = webClass('paddingTop:16') as string;
    expect(name).toMatch(/^bl[0-9a-z]+$/);
    expect(webSheet()).toContain(`.${name}{padding-top:16px;}`);
    expect(webClass('backgroundColor:@primary')).toMatch(/^bl/);
    expect(webClass('paddingTop:17')).toBeUndefined();
  });

  it('are absent on native, which keeps only the geometry properties', () => {
    expect(native.webClass('paddingTop:16')).toBeUndefined();
    expect(native.webSheet()).toBe('');
    expect(native.webClasses().size).toBe(0);
    expect(native.GEOMETRY_VAR).toEqual(GEOMETRY_VAR);
  });
});
