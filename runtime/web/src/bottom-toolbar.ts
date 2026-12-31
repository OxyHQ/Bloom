import { bind, el, insert, type Child } from './core';
import { $env, applyAdaptiveControls, environmentValues } from './environment';
import { HStack, type BloomElement } from './nodes';
import { m$glass } from './modifiers';
import { $r, $v, type Value } from './reactive';

/** The compiler builds bottom toolbar controls in this environment, including views in dynamic branches. */
export function bottomToolbarControlEnvironment(presentation: Value<string>) {
  const style = $env(environmentValues.buttonStyle);
  const size = $env(environmentValues.controlSize);
  return [
    [
      environmentValues.inputPlate,
      $r(() => ($v(presentation) === 'floating' ? 'floating' : 'field')),
    ],
    [
      environmentValues.buttonStyle,
      $r(() => ($v(presentation) === 'floating' ? 'glass' : style())),
    ],
    [environmentValues.controlSize, $r(() => ($v(presentation) === 'floating' ? 'md' : size()))],
  ] as const;
}

export function BottomToolbar(...children: Child[]): BloomElement {
  const bottomToolbar: BloomElement = el('footer', 'bl-bottom-toolbar');
  applyAdaptiveControls(bottomToolbar);
  const actions = el('div', 'bl-bottom-toolbar-actions');
  insert(bottomToolbar, children);
  bottomToolbar.$own = {
    presentation: (presentation: Value<string>) =>
      bind(presentation, (value) => {
        bottomToolbar.dataset.presentation = value;
      }),
    toolbar: (...items: Child[]) => {
      insert(actions, items);
      bottomToolbar.appendChild(actions);
    },
    scrollEdge: (edge: Value<string>) =>
      bind(edge, (value) => {
        bottomToolbar.dataset.scrollEdge = value;
      }),
  };
  return bottomToolbar;
}

/** One plate for joined actions. A bottom bar reuses its stable slot as
 * the group so the player can stay mounted while the tabs change shape. */
export function toolbarGroupPlate(group: BloomElement): BloomElement {
  group.classList.add('bl-toolbar-group');
  return m$glass(group);
}

export function ToolbarGroup(...children: Child[]): BloomElement {
  return toolbarGroupPlate(HStack(...children));
}
