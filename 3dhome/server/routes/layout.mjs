import { HttpError, readJson, sendJson, expectedRevision } from './http.mjs';

export async function layoutRoute(req, res, pathname, store) {
  const method = req.method;
  if (pathname === '/api/layout') {
    if (method === 'GET' || method === 'HEAD') return sendJson(req, res, 200, store.loadLayout());
    if (method === 'DELETE') { store.clearLayout(expectedRevision(req)); return sendJson(req, res, 200, { ok: true }); }
    if (method === 'PUT') return sendJson(req, res, 200, store.saveLayout(await readJson(req), expectedRevision(req)));
    throw new HttpError(405, 'Method not allowed');
  }
  if (pathname === '/api/layout/history' || /^\/api\/layout\/history\/\d+$/.test(pathname)) {
    if (!['GET','HEAD'].includes(method)) throw new HttpError(405,'Method not allowed');
    if (pathname.endsWith('/history')) return sendJson(req,res,200,store.listVersions());
    const snapshot = store.loadVersion(Number(pathname.split('/').at(-1)));
    if (!snapshot) throw new HttpError(404, 'Version no longer available');
    return sendJson(req,res,200,snapshot);
  }
  if (pathname === '/api/layout/import') {
    if (method !== 'PUT') throw new HttpError(405, 'Method not allowed');
    const expected = expectedRevision(req);
    if (expected === null) throw new HttpError(428, 'revision required');
    return sendJson(req, res, 200, store.importLayout(await readJson(req), expected));
  }
  if (pathname === '/api/layout/import-backup') {
    if (method === 'HEAD') {
      res.setHeader('X-Has-Backup', store.hasImportBackup() ? '1' : '0');
      return sendJson(req, res, 200, {});
    }
    if (method === 'GET') return sendJson(req, res, 200, { layout: store.loadImportBackup() });
    throw new HttpError(405, 'Method not allowed');
  }
  return false;
}
