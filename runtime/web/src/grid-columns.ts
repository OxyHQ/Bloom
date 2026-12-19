// `Grid(…).flow(.columns)` on the DOM: one stack per column, each taking every `columns`-th cell (cell `i` in column `i % k`), each
// stack top-aligned and its cells `spacing` apart, as the kit's `ResponsiveGrid flow="columns"` and Compose's `ResponsiveGrid.kt` draw it.
//
// CSS still chooses the columns: the grid keeps its `auto-fit` tracks (as many as fit at least `.minCellWidth`, at most `.columns`), and
// the count `k` is read from them. CSS cannot send every k-th cell to one column, so each cell is placed in its column (`grid-column`)
// and spans as many 1px rows as it is tall, plus the gap to the next cell of its column (`grid-row-end: span …`); `grid-auto-flow:
// dense` starts each at the first free row of its column, so the columns stack independently (`nodes.css`, `.bl-grid-colflow`).
// The placement is written when sizes are known (a `ResizeObserver` on the grid and its cells, which reports before the frame is
// painted), so the first painted frame is already in columns; cells added or removed are placed again.

export function columnFlow(grid: HTMLElement): () => void {
  grid.classList.add('bl-grid-colflow');
  // The gap between a column's cells is in their spans: the rows themselves have none.
  grid.style.rowGap = '0px';
  const View = grid.ownerDocument.defaultView;
  const place = () => {
    const cells = Array.from(grid.children).filter(
      (c): c is HTMLElement => c instanceof View!.HTMLElement && !c.hidden,
    );
    // The tracks CSS chose (collapsed empty ones included), and the gap between columns, which is also the gap between cells.
    const style = View!.getComputedStyle(grid);
    const tracks = style.gridTemplateColumns.split(' ').filter(Boolean).length;
    const columns = Math.max(1, Math.min(tracks || 1, cells.length));
    const gap = Math.round(Number.parseFloat(style.columnGap) || 0);
    cells.forEach((cell, i) => {
      cell.style.gridColumn = String((i % columns) + 1);
      const height = Math.ceil(cell.getBoundingClientRect().height);
      const below = i + columns < cells.length ? gap : 0;
      cell.style.gridRowEnd = `span ${Math.max(1, height + below)}`;
    });
  };
  const restore = () => {
    grid.classList.remove('bl-grid-colflow');
    grid.style.rowGap = 'var(--bl-grid-gap)';
  };
  if (!View || typeof View.ResizeObserver !== 'function') return restore;
  const sizes = new View.ResizeObserver(place);
  const watch = () => {
    for (const cell of Array.from(grid.children)) sizes.observe(cell);
  };
  sizes.observe(grid);
  watch();
  const added = new View.MutationObserver(() => {
    watch();
    place();
  });
  added.observe(grid, { childList: true });
  return () => {
    sizes.disconnect();
    added.disconnect();
    restore();
    for (const cell of Array.from(grid.children)) {
      if (cell instanceof View.HTMLElement) {
        cell.style.removeProperty('grid-column');
        cell.style.removeProperty('grid-row-end');
      }
    }
  };
}
