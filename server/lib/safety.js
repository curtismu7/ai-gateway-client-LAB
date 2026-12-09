'use strict';
// Host check (DNS-rebinding guard) and same-origin writes.
//  - Host: loopback, or a name in LAB_ALLOWED_HOSTS (the lab-proxy's name for this app), else 421 bad_host.
//  - Writes with an Origin: Origin host must equal Host, or the request came through the lab-proxy (see below). Cross-site is refused.

const LOOPBACK_HOSTNAMES = new Set(['127.0.0.1', 'localhost', '[::1]']);

// Extra Host names this app answers to (family standard): LAB_ALLOWED_HOSTS, comma separated host names that point at this Mac,
// such as the lab-proxy's ai-gateway-client.local.ping-devops.com. Loopback always works; unset = loopback only.
const HOSTNAME = /^(?=.{1,253}$)[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)*$/i;
function allowedHostsFrom(env = process.env) {
  const names = String(env.LAB_ALLOWED_HOSTS || '').split(',').map((h) => h.trim().toLowerCase()).filter(Boolean);
  for (const h of names) if (!HOSTNAME.test(h)) throw new Error(`LAB_ALLOWED_HOSTS: not a host name: ${h}`);
  return new Set(names);
}

const hostName = (hostHeader) => String(hostHeader || '').trim().toLowerCase().replace(/:\d+$/, '');

// Only a request to the explicitly allowed upstream name may carry the proxy's public origin.
// Loopback requests must never gain an arbitrary browser authority from forwarded headers.
function forwardedOrigin(req, allowedHosts = new Set()) {
  if (!allowedHosts.has(hostName(req.get('host')))) return null;
  const proto = String(req.get('x-forwarded-proto') || 'https').toLowerCase();
  const authority = String(req.get('x-forwarded-host') || '').toLowerCase();
  if (!authority || !['http', 'https'].includes(proto)) return null;
  try {
    const url = new URL(`${proto}://${authority}`);
    const defaultPort = proto === 'https' ? '443' : '80';
    // URL.host drops an explicit default port; compare the equivalent forms.
    return url.host === authority || `${url.host}:${defaultPort}` === authority ? url.origin : null;
  } catch {
    return null;
  }
}

function makeGuard(allowedHosts = new Set()) {
  return function hostAndOriginGuard(req, res, next) {
    const hostname = hostName(req.headers.host);
    if (!LOOPBACK_HOSTNAMES.has(hostname) && !allowedHosts.has(hostname)) return res.status(421).json({ error: 'bad_host' });
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      if (String(req.headers['sec-fetch-site'] || '').toLowerCase() === 'cross-site') return res.status(403).json({ error: 'cross_origin_write' });
      if (req.headers.origin) {
        let origin = '';
        let ownOrigin = '';
        try {
          if (req.headers.origin === 'null') throw new Error('opaque origin');
          if (/:\d{6,}(?:[/?#]|$)/.test(req.headers.origin)) throw new Error('invalid origin port');
          const parsed = new URL(req.headers.origin);
          // An Origin is a scheme and authority only. Parsing alone would
          // silently discard credentials, a path, query or fragment.
          if (['http:', 'https:'].includes(parsed.protocol) && !parsed.username && !parsed.password
              && parsed.pathname === '/' && !parsed.search && !parsed.hash) origin = parsed.origin.toLowerCase();
          // Normalize both sides. A raw port with more than five digits is invalid.
          const authority = String(req.headers.host || '').toLowerCase();
          const rawPort = authority.slice(authority.lastIndexOf(':') + 1);
          if (/^\d{6,}$/.test(rawPort)) throw new Error('invalid host port');
          ownOrigin = new URL(`${req.protocol === 'https' ? 'https' : 'http'}://${authority}`).origin;
        } catch { /* an invalid origin or Host never passes */ }
        const publicOrigin = forwardedOrigin(req, allowedHosts);
        if (!origin || (origin !== ownOrigin && origin !== publicOrigin)) return res.status(403).json({ error: 'cross_origin_write' });
      }
    }
    next();
  };
}

module.exports = { allowedHostsFrom, forwardedOrigin, makeGuard, LOOPBACK_HOSTNAMES };
