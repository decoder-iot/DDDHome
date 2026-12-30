import path from 'node:path';
import { HttpError, readJson, sendJson } from './http.mjs';
import { layoutRoute } from './layout.mjs';

// Called only after server authentication. Keep family access deny-by-default
// and before every feature handler, including features added in the future.
export function createApiRouter({ store, ai, addonIngress, familyHaToken }) {
  return async function route(req, res, pathname, family) {
    const method = req.method;
    if (family) {
      if (!['GET','HEAD'].includes(method)) throw new HttpError(403, 'Control-only account');
      if (pathname === '/api/layout') return sendJson(req, res, 200, { ...store.loadLayout(), controlOnly: true });
      if (pathname === '/api/preferences') return sendJson(req, res, 200, { guided: true });
      if (pathname === '/api/settings') {
        const { haUrl } = store.loadSettings();
        return sendJson(req, res, 200, { haUrl, token: familyHaToken || '', autoConnect: !!familyHaToken });
      }
      throw new HttpError(403, 'Control-only account');
    }
    if (pathname.startsWith('/api/ai/')) {
      const body = ['POST', 'PUT'].includes(method) ? await readJson(req) : undefined;
      const result = await ai.handle(method === 'HEAD' ? 'GET' : method, pathname, body);
      return sendJson(req, res, result.status, result.body);
    }
    if (pathname.startsWith('/api/layout')) return layoutRoute(req, res, pathname, store);
    if (pathname === '/api/preferences') {
      if (method === 'GET' || method === 'HEAD') return sendJson(req, res, 200, store.loadPreferences());
      if (method === 'PUT') return sendJson(req, res, 200, store.savePreferences(await readJson(req)));
      throw new HttpError(405, 'Method not allowed');
    }
    if (pathname === '/api/settings') {
      if (addonIngress) {
        if (!['GET', 'HEAD'].includes(method)) throw new HttpError(405, 'Managed by Home Assistant');
        return sendJson(req, res, 200, { managed: true, autoConnect: true });
      }
      if (method === 'GET' || method === 'HEAD') return sendJson(req, res, 200, store.loadSettings());
      if (method === 'PUT') return sendJson(req, res, 200, store.saveSettings(await readJson(req)));
      throw new HttpError(405, 'Method not allowed');
    }
    if (pathname === '/api/health' && ['GET', 'HEAD'].includes(method)) return sendJson(req, res, 200, { ok: true, sqlite: path.basename(store.dbPath) });
    return false;
  };
}
