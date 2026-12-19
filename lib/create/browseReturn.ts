const BROWSE_RETURN_KEY = 'stream.browseReturn.v1';

function pathOnly(href: string): string {
  const q = href.indexOf('?');
  return q === -1 ? href : href.slice(0, q);
}

function searchOf(href: string): URLSearchParams {
  const q = href.indexOf('?');
  return new URLSearchParams(q === -1 ? '' : href.slice(q + 1));
}

export function isCreateBrowseHref(href: string): boolean {
  const path = pathOnly(href);
  if (path === '/create' || path.startsWith('/create/')) return true;
  if (path === '/signin' || path === '/signup') return true;
  if (path === '/dashboard') {
    const params = searchOf(href);
    return params.get('tab') === 'songs' && params.get('new') === '1';
  }
  return false;
}

export function rememberBrowseHref(
  href: string,
  storage: Pick<Storage, 'setItem'> | null = typeof sessionStorage === 'undefined' ? null : sessionStorage
): void {
  if (!href.startsWith('/') || isCreateBrowseHref(href) || !storage) return;
  try {
    storage.setItem(BROWSE_RETURN_KEY, href);
  } catch {
    // Private mode can block storage. Home is the fallback.
  }
}

export function browseReturnHref(
  storage: Pick<Storage, 'getItem'> | null = typeof sessionStorage === 'undefined' ? null : sessionStorage
): string {
  if (!storage) return '/';
  try {
    const saved = storage.getItem(BROWSE_RETURN_KEY);
    if (saved && saved.startsWith('/') && !isCreateBrowseHref(saved)) return saved;
  } catch {
    // Private mode can block storage. Home is the fallback.
  }
  return '/';
}
