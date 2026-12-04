import { bind, el, insert, type Child } from './core';
import { $env, environmentValues } from './environment';
import { HStack, type BloomElement } from './nodes';
import { m$glass } from './modifiers';
import { $r, $v, type Value } from './reactive';

/** The compiler builds footer controls in this environment, including views in dynamic branches. */
export function footerControlEnvironment(presentation: Value<string>) {
  const style = $env(environmentValues.buttonStyle);
  const size = $env(environmentValues.controlSize);
  return [
    [environmentValues.inputPlate, $r(() => ($v(presentation) === 'floating' ? 'floating' : 'field'))],
    [
      environmentValues.buttonStyle,
      $r(() => ($v(presentation) === 'floating' ? 'glass' : style())),
    ],
    [environmentValues.controlSize, $r(() => ($v(presentation) === 'floating' ? 'md' : size()))],
  ] as const;
}

export function PageFooter(...children: Child[]): BloomElement {
  const footer: BloomElement = el('footer', 'bl-page-footer');
  const actions = el('div', 'bl-page-footer-actions');
  insert(footer, children);
  footer.$own = {
    presentation: (presentation: Value<string>) =>
      bind(presentation, (value) => {
        footer.dataset.presentation = value;
      }),
    toolbar: (...items: Child[]) => {
      insert(actions, items);
      footer.appendChild(actions);
    },
    scrollEdge: (edge: Value<string>) =>
      bind(edge, (value) => {
        footer.dataset.scrollEdge = value;
      }),
  };
  return footer;
}

export function ToolbarGroup(...children: Child[]): BloomElement {
  const group = m$glass(HStack(...children));
  group.classList.add('bl-toolbar-group');
  return group;
}
