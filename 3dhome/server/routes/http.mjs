export const MAX_BODY = 20 * 1024 * 1024;

export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

export function sendJson(req, res, status, value) {
  if (res.destroyed || res.writableEnded) return true;
  const raw = Buffer.from(JSON.stringify(value));
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': raw.length, 'Cache-Control': 'no-store',
    ...(status === 401 ? { 'WWW-Authenticate': 'Basic realm="DDDHome", charset="UTF-8"' } : {}) });
  res.end(req.method === 'HEAD' ? undefined : raw);
  return true;
}

export function expectedRevision(req) {
  if (req.headers['if-match'] === undefined) return null;
  const match = /^(?:"(\d+)"|(\d+))$/.exec(req.headers['if-match']);
  const expected = Number(match?.[1] ?? match?.[2]);
  if (!match || !Number.isSafeInteger(expected)) throw new HttpError(400, 'invalid revision');
  return expected;
}

export function readJson(req) {
  const declared = req.headers['content-length'];
  if (declared !== undefined && (!/^\d+$/.test(declared) || Number(declared) > MAX_BODY)) return Promise.reject(new HttpError(Number(declared) > MAX_BODY ? 413 : 400, 'payload too large or invalid Content-Length'));
  return new Promise((resolve, reject) => {
    let chunks = [], size = 0, settled = false;
    req.on('data', chunk => {
      if (settled) return;
      size += chunk.length;
      if (size > MAX_BODY) { settled = true; chunks = []; reject(new HttpError(413, 'payload too large')); }
      else chunks.push(chunk);
    });
    req.on('end', () => {
      if (settled) return;
      settled = true;
      if (!size) return reject(new HttpError(400, 'empty body'));
      try {
        const data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)));
        if (!data || typeof data !== 'object' || Array.isArray(data)) return reject(new HttpError(400, 'body must be a JSON object'));
        resolve(data);
      } catch { reject(new HttpError(400, 'invalid JSON')); }
    });
    req.on('error', () => { if (!settled) { settled = true; reject(new HttpError(400, 'request interrupted')); } });
    req.on('aborted', () => { if (!settled) { settled = true; reject(new HttpError(400, 'request interrupted')); } });
  });
}
