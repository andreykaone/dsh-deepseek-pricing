import { fetchPricing } from './pricing.js';
import { deepseekCostProjection } from './cost.js';
import { fetchCbrRates } from './fx.js';

const ROUTE_PATH = '/dsh-deepseek-pricing/pricing';
const CACHE_TTL_MS = 5 * 60 * 1000;
const FX_CACHE_TTL_MS = 60 * 60 * 1000;

function jsonResponse(response, status, body, headOnly) {
  const payload = JSON.stringify(body);
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(payload),
  });
  response.end(headOnly ? undefined : payload);
}

export async function apply(ctx) {
  const sessionProjections = ctx.get('sessionProjections');
  if (sessionProjections === undefined) {
    console.warn('[deepseek-pricing] sessionProjections is unavailable; chat cost tracking was not registered');
  } else {
    try {
      await sessionProjections.register(deepseekCostProjection);
    } catch (error) {
      console.warn(
        '[deepseek-pricing] chat cost projection registration failed:',
        error instanceof Error ? error.message : String(error)
      );
    }
  }

  const webServer = ctx.get('webServer');
  if (webServer === undefined) {
    console.warn('[deepseek-pricing] webServer is unavailable; the pricing route was not registered');
    return;
  }

  let cache = null;
  let inflight = null;
  let fxCache = null;
  let fxInflight = null;

  const loadFx = async (force) => {
    const now = Date.now();
    if (!force && fxCache !== null && now - fxCache.fetchedAtMs < FX_CACHE_TTL_MS) {
      return { ...fxCache.payload, stale: false };
    }
    if (fxInflight !== null) return fxInflight;
    fxInflight = (async () => {
      try {
        const fresh = await fetchCbrRates();
        fxCache = { fetchedAtMs: Date.now(), payload: fresh };
        return { ...fresh, stale: false };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        if (fxCache !== null) return { ...fxCache.payload, stale: true, error: message };
        return { ok: false, error: message };
      } finally {
        fxInflight = null;
      }
    })();
    return fxInflight;
  };

  const load = async (force) => {
    const now = Date.now();
    if (!force && cache !== null && now - cache.fetchedAtMs < CACHE_TTL_MS) {
      return { ...cache.payload, stale: false };
    }
    if (inflight !== null) return inflight;
    inflight = (async () => {
      try {
        const [fresh, fx] = await Promise.all([fetchPricing(), loadFx(force)]);
        cache = { fetchedAtMs: Date.now(), payload: { ...fresh, fx } };
        return { ...cache.payload, stale: false };
      } catch (error) {
        if (cache !== null) {
          return {
            ...cache.payload,
            stale: true,
            refreshError: error instanceof Error ? error.message : String(error),
          };
        }
        throw error;
      } finally {
        inflight = null;
      }
    })();
    return inflight;
  };

  let dispose;
  try {
    dispose = webServer.register({
      kind: 'exact',
      path: ROUTE_PATH,
      // Public pricing and CBR data only. DSH 0.3.0-rc.4 defaults named
      // handler routes to authenticated access, which the desktop client's
      // same-origin fetch does not satisfy.
      auth: 'anonymous',
      handler: async (request, response) => {
        if (request.method !== 'GET' && request.method !== 'HEAD') {
          jsonResponse(response, 405, { ok: false, error: 'Method not allowed' }, false);
          return;
        }
        const url = new URL(request.url || ROUTE_PATH, 'http://localhost');
        const force = url.searchParams.get('refresh') === '1';
        try {
          const data = await load(force);
          jsonResponse(response, 200, { ok: true, ...data }, request.method === 'HEAD');
        } catch (error) {
          jsonResponse(
            response,
            502,
            { ok: false, error: error instanceof Error ? error.message : String(error) },
            request.method === 'HEAD'
          );
        }
      },
    });
  } catch (error) {
    console.warn(
      '[deepseek-pricing] pricing route registration failed:',
      error instanceof Error ? error.message : String(error)
    );
    return;
  }

  ctx.effect(() => dispose);
}
