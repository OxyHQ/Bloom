// Only the standalone web entry calls this. An embedded Bloom view inherits its host's notice.
type Labels = { offline: string; restored: string };
type Catalog = Record<string, Labels> & { en: Labels };

export function observeConnection(notice: HTMLElement, messages: Catalog) {
  const browser = window;
  let state: 'offline' | 'restored' | null = null;
  let clear: number | undefined;
  // Fixed page controls can clear the same measured status line as a BloomProvider host.
  // The stylesheet supplies the first frame's height before ResizeObserver measures wrapped text.
  const layout = notice.ownerDocument.body.style;
  const heightProperty = '--bloom-connection-notice-height';
  const size =
    typeof ResizeObserver === 'undefined'
      ? undefined
      : new ResizeObserver(([entry]) => {
          if (state === null || !entry) return;
          const height =
            entry.borderBoxSize?.[0]?.blockSize ?? notice.getBoundingClientRect().height;
          layout.setProperty(heightProperty, `${height}px`);
        });
  size?.observe(notice, { box: 'border-box' });
  function render() {
    if (state === null) {
      notice.textContent = '';
      layout.removeProperty(heightProperty);
      return;
    }
    const languages = browser.navigator.languages?.length
      ? browser.navigator.languages
      : [browser.navigator.language];
    const language =
      languages
        .map((tag) => tag.toLowerCase().replace(/-.*/, ''))
        .find((key) => messages[key]?.offline) ?? 'en';
    notice.lang = language;
    notice.textContent = (messages[language] ?? messages.en)[state];
  }
  function reconcile() {
    if (browser.navigator.onLine === false) {
      if (state === 'offline') return;
      browser.clearTimeout(clear);
      state = 'offline';
    } else if (state === 'offline' && browser.navigator.onLine === true) {
      state = 'restored';
      clear = browser.setTimeout(() => {
        state = null;
        render();
      }, 2500);
    } else {
      return;
    }
    render();
  }
  browser.addEventListener('offline', reconcile);
  browser.addEventListener('online', reconcile);
  browser.addEventListener('pageshow', reconcile);
  browser.addEventListener('languagechange', render);
  reconcile();
  return () => {
    browser.removeEventListener('offline', reconcile);
    browser.removeEventListener('online', reconcile);
    browser.removeEventListener('pageshow', reconcile);
    browser.removeEventListener('languagechange', render);
    browser.clearTimeout(clear);
    size?.disconnect();
    layout.removeProperty(heightProperty);
  };
}
