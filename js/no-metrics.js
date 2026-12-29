// MediaPipe Tasks sends usage metrics (never photos) to this Google address.
// The booth answers that one request itself, so nothing about the party leaves
// the phone except uploads to the host's own script. The library is unmodified.
const METRICS_HOST = 'odml.pa.googleapis.com';
const isMetrics = (u) => { try { return new URL(u, location.href).hostname === METRICS_HOST; } catch { return false; } };

const realFetch = self.fetch.bind(self);
self.fetch = (input, init) =>
  isMetrics(typeof input === 'string' ? input : input?.url ?? String(input))
    ? Promise.resolve(new Response(null, { status: 204 }))
    : realFetch(input, init);

const realOpen = XMLHttpRequest.prototype.open;
XMLHttpRequest.prototype.open = function (method, url, ...rest) {
  return isMetrics(url) ? realOpen.call(this, 'GET', 'data:,', ...rest) : realOpen.call(this, method, url, ...rest);
};
