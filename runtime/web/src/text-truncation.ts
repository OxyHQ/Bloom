// A line limit and the place to cut it are independent, reactive inputs.
// Only head and middle need runs of their own. Keep the original text nodes
// (including their bindings) so changing the limit can put them back.
import { el } from './core';
import type { BloomElement } from './nodes';

type Graphemes = { segment(text: string): Iterable<{ segment: string }> };
const Segmenter = (Intl as unknown as { Segmenter?: new () => Graphemes }).Segmenter;
let graphemes: Graphemes | undefined;

function halves(text: string): [string, string] {
  // Segment only the opted-in, middle-cut labels. Never split a flag, a
  // family emoji or a character with combining marks between the runs.
  if (!Segmenter) return [text, ''];
  graphemes ??= new Segmenter();
  const chars = Array.from(graphemes.segment(text), (part) => part.segment);
  const mid = Math.ceil(chars.length / 2);
  return [chars.slice(0, mid).join(''), chars.slice(mid).join('')];
}

/** Let the browser clip to the available width. No canvas, resize or font observers. */
export function splitLine(e: BloomElement, middle: boolean): () => void {
  const sources = [...e.childNodes];
  const end = el('span', 'bl-line-end');
  const words = el('span', 'bl-line-words');
  end.append(words);
  const onText = e.$text;
  if (middle) {
    const start = el('span', 'bl-line-start');
    if (sources.every((n) => n.nodeType === 3)) {
      const draw = () => {
        const [prefix, suffix] = halves(sources.map((n) => n.textContent).join(''));
        start.textContent = prefix;
        words.textContent = suffix;
      };
      e.$text = draw;
      draw();
    } else {
      // Preserve links, inline styles and their event handlers. Split at
      // the closest run boundary instead of copying interactive elements.
      const mid = Math.ceil(sources.length / 2);
      start.append(...sources.slice(0, mid));
      words.append(...sources.slice(mid));
    }
    e.replaceChildren(start, end);
  } else {
    words.append(...sources);
    e.replaceChildren(end);
  }
  return () => {
    e.$text = onText;
    e.replaceChildren(...sources);
  };
}
