// Node's fetch (undici) throws a bare `TypeError: fetch failed` for ANY
// network-level problem (DNS, timeout, reset, TLS, blocked IPv6...) and hides
// the real reason in `error.cause`. Without unwrapping it, the only thing you
// ever see is "fetch failed". These helpers dig the real reason out.

export function describeNetworkError(err: unknown): string {
  const e = err as any;
  const cause = e?.cause;
  const parts: string[] = [];

  const add = (x: any) => {
    if (!x) return;
    const s = [x.code, x.message].filter(Boolean).join(': ');
    if (s && !parts.includes(s)) parts.push(s);
  };

  add(cause);
  // AggregateError = Node tried several addresses (usually IPv6 + IPv4) and
  // every one failed; list each one so you can see which family is broken.
  if (Array.isArray(cause?.errors)) cause.errors.forEach(add);
  if (parts.length === 0) add(e);

  return parts.join(' | ') || 'unknown network error';
}

const TRANSIENT_CODES = new Set([
  'ETIMEDOUT',
  'ECONNRESET',
  'ECONNREFUSED',
  'EAI_AGAIN',
  'ENETUNREACH',
  'EHOSTUNREACH',
  'UND_ERR_CONNECT_TIMEOUT',
  'UND_ERR_SOCKET',
  'UND_ERR_HEADERS_TIMEOUT',
  'UND_ERR_BODY_TIMEOUT',
]);

// Worth retrying: flaky connections usually succeed on the second try.
export function isTransientNetworkError(err: unknown): boolean {
  const e = err as any;
  const c = e?.cause;
  const codes = [c?.code, ...(Array.isArray(c?.errors) ? c.errors.map((x: any) => x?.code) : [])];
  if (codes.some((code) => code && TRANSIENT_CODES.has(code))) return true;
  return e?.name === 'TypeError' && e?.message === 'fetch failed';
}
