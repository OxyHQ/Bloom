// The top chrome stack's one derivation (ADR 0020) against the cases Android and iOS are held to as well (`runtime/conformance/chrome-stack.cases`).

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  chromeStackState,
  type StackEdge,
  type StackMember,
  type StackToolbar,
} from '../chrome-stack-model';

const CASES = join(__dirname, '..', '..', '..', 'conformance', 'chrome-stack.cases');

const members = (field: string): StackMember[] =>
  field === '-'
    ? []
    : field.split(',').map((m) => {
        const [flow, height, shown, folded] = m.split(':');
        return {
          flow: flow === '-' ? null : Number(flow),
          height: Number(height),
          shown: shown === '1',
          folded: folded === '1',
        };
      });

const cases = readFileSync(CASES, 'utf8')
  .split('\n')
  .filter((line) => line.trim() !== '' && !line.startsWith('#'))
  .map((line) => {
    const [name, input, pinned, content, want] = line.split('|').map((f) => f.trim());
    const [toolbar, edge, foot, offset] = input!.split(/\s+/);
    const [live, stuck, fill, edgeOut, memberFill, hairline, height, lineTop] = want!
      .split(/\s+/)
      .map(Number);
    return {
      name: name!,
      input: {
        toolbar: toolbar as StackToolbar,
        edge: edge as StackEdge,
        foot: Number(foot),
        offset: Number(offset),
        members: members(pinned!),
        content: members(content!),
      },
      want: { live, stuck, fill, edge: edgeOut, memberFill, hairline, height, line: lineTop },
    };
  });

describe('the top chrome stack', () => {
  it('has its cases', () => {
    expect(cases.length).toBeGreaterThan(20);
  });
  it.each(cases.map((c) => [c.name, c] as const))('%s', (_name, c) => {
    expect(chromeStackState(c.input)).toEqual(c.want);
  });
  it('is transparent at rest whatever is under the toolbar', () => {
    for (const c of cases.filter(
      (k) => k.input.offset === 0 && k.input.toolbar === 'floating' && k.input.edge === 'auto',
    ))
      expect([c.name, c.want.fill, c.want.edge, c.want.memberFill]).toEqual([c.name, 0, 0, 0]);
  });
});
