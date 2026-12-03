// Only the standalone web entry calls this. An embedded Bloom view inherits its host's notice.
type Catalog = Record<string, { offline: string; restored: string }>;

export function observeConnection(notice: HTMLElement, messages: Catalog) {
  const browser = window;
  let state: 'offline' | 'restored' | null = null;
  let clear: number | undefined;
  function render() {
    if (state === null) {
      notice.textContent = '';
      return;
    }
    const languages = browser.navigator.languages?.length
      ? browser.navigator.languages
      : [browser.navigator.language];
    const language =
      languages.map((tag) => tag.toLowerCase().split('-')[0]).find((key) => messages[key]) ?? 'en';
    notice.lang = language;
    notice.textContent = messages[language][state];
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
  };
}
