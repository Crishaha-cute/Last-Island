function getConfiguredServerBase(): string {
  const raw = (import.meta.env.VITE_SERVER_URL || '').trim();
  if (!raw) return '';
  return raw.replace(/\/+$/, '');
}

export function getApiUrl(path: string): string {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  const base = getConfiguredServerBase();
  return base ? `${base}${normalized}` : normalized;
}

export function getColyseusEndpoint(): string {
  const base = getConfiguredServerBase();
  if (base) {
    if (base.startsWith('https://')) {
      return `wss://${base.slice('https://'.length)}`;
    }
    if (base.startsWith('http://')) {
      return `ws://${base.slice('http://'.length)}`;
    }
    if (base.startsWith('wss://') || base.startsWith('ws://')) {
      return base;
    }
    return `wss://${base}`;
  }
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}`;
}
