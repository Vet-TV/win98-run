import createCheckoutSession from '../api/create-checkout-session.js';
import createPortalSession from '../api/create-portal-session.js';
import relayAccess from '../api/relay-access.js';
import stripeWebhook from '../api/stripe-webhook.js';

const ROUTES = {
  '/api/create-checkout-session': createCheckoutSession,
  '/api/create-portal-session': createPortalSession,
  '/api/relay-access': relayAccess,
  '/api/stripe-webhook': stripeWebhook,
};

function syncEnv(env) {
  if (!env) return;
  for (const [key, value] of Object.entries(env)) {
    if (typeof value === 'string') {
      process.env[key] = value;
    }
  }
}

async function runHandler(handler, request) {
  const bodyBuf = Buffer.from(await request.arrayBuffer());
  const headers = {};
  request.headers.forEach((v, k) => { headers[k.toLowerCase()] = v; });

  const req = {
    method: request.method,
    url: request.url,
    headers,
    async *[Symbol.asyncIterator]() {
      if (bodyBuf.length) yield bodyBuf;
    },
  };

  let statusCode = 200;
  const resHeaders = new Headers();
  const chunks = [];
  const res = {
    set statusCode(code) { statusCode = code; },
    get statusCode() { return statusCode; },
    setHeader(name, value) { resHeaders.set(name, String(value)); },
    getHeader(name) { return resHeaders.get(name); },
    end(data) {
      if (data !== undefined && data !== null) {
        chunks.push(typeof data === 'string' ? Buffer.from(data) : Buffer.from(data));
      }
    },
  };

  await handler(req, res);
  return new Response(chunks.length ? Buffer.concat(chunks) : null, {
    status: statusCode,
    headers: resHeaders,
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const handler = ROUTES[url.pathname];
    if (handler) {
      syncEnv(env);
      return runHandler(handler, request);
    }
    return env.ASSETS.fetch(request);
  },
};
