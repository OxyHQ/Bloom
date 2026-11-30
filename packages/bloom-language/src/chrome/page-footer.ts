/**
 * A page's foot (Bloom `PageFooter`), and its host.
 *
 * The host registers here, beside the constructors (chrome-renderer.ts): it
 * loads with them, and an app that makes none of these nodes carries neither.
 */
import { defineControls } from '../controls/draw';
import { Node, type Child, type PageFooterView } from '../node';
import { chromeRenderer } from './chrome-renderer';
import { PageFooterHost } from './page-footer-host';

defineControls({ pageFooter: chromeRenderer(PageFooterHost, true) });

/** A page's foot (Bloom `PageFooter`): its content, then its actions (`.toolbar`), on a scrim. */
export function PageFooter(...children: Child[]): PageFooterView {
  return new Node('pageFooter', null, children);
}
