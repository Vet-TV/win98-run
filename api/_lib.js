// Shared helpers for win98-run billing functions (Phase C).
// Dependency-free: Stripe and Supabase are called over HTTPS so the
// static Vercel deployment needs no install step.
export function getSiteUrl() { return (process.env.SITE_URL || 'https://win98run.app').replace(/\/$/, ''); }
export function getSupabaseUrl() { return (process.env.SUPABASE_URL || '').replace(/\/$/, ''); }
export function getServiceKey() { return process.env.SUPABASE_SERVICE_ROLE_KEY || ''; }
export function getAnonKey() { return process.env.SUPABASE_ANON_KEY || getServiceKey(); }
export function getStripeKey() { return process.env.STRIPE_SECRET_KEY || ''; }

export function missingBillingVars() {
  const missing = [];
  if (!getStripeKey()) missing.push('STRIPE_SECRET_KEY');
  if (!process.env.STRIPE_PRICE_MONTHLY) missing.push('STRIPE_PRICE_MONTHLY');
  if (!process.env.STRIPE_PRICE_YEARLY) missing.push('STRIPE_PRICE_YEARLY');
  if (!getSupabaseUrl()) missing.push('SUPABASE_URL');
  if (!getServiceKey()) missing.push('SUPABASE_SERVICE_ROLE_KEY');
  return missing;
}

export function billingConfigured() {
  return missingBillingVars().length === 0;
}

export function json(res, status, obj) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(obj));
}

export async function readRawBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  return Buffer.concat(chunks);
}

export async function readJsonBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  const raw = await readRawBody(req);
  if (!raw.length) return {};
  try { return JSON.parse(raw.toString('utf8')); } catch { return {}; }
}

// Verify the caller's Supabase access token; returns the user or null.
export async function supabaseUser(req) {
  const auth = req.headers.authorization || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  if (!token || !getSupabaseUrl()) return null;
  const r = await fetch(`${getSupabaseUrl()}/auth/v1/user`, {
    headers: { apikey: getAnonKey(), Authorization: `Bearer ${token}` }
  });
  if (!r.ok) return null;
  return r.json();
}

// PostgREST call with the service_role key (server-only, bypasses RLS).
export async function supabaseAdmin(path, { method = 'GET', body, prefer } = {}) {
  const serviceKey = getServiceKey();
  const headers = { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, 'Content-Type': 'application/json' };
  if (prefer) headers.Prefer = prefer;
  const r = await fetch(`${getSupabaseUrl()}/rest/v1/${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const text = await r.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { /* keep null */ }
  if (!r.ok) throw new Error(`Supabase ${method} ${path} failed (${r.status}): ${text.slice(0, 200)}`);
  return data;
}

function formEncode(obj, prefix, out) {
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (Array.isArray(v)) v.forEach((item, i) => {
      if (item && typeof item === 'object') formEncode(item, `${key}[${i}]`, out);
      else out.push(`${encodeURIComponent(`${key}[${i}]`)}=${encodeURIComponent(item)}`);
    });
    else if (typeof v === 'object') formEncode(v, key, out);
    else out.push(`${encodeURIComponent(key)}=${encodeURIComponent(v)}`);
  }
  return out;
}

export async function stripe(path, params, method = 'POST') {
  const isGet = method === 'GET';
  const url = `https://api.stripe.com/v1/${path}${isGet && params ? '?' + formEncode(params, '', []).join('&') : ''}`;
  const r = await fetch(url, {
    method,
    headers: { Authorization: `Bearer ${getStripeKey()}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: isGet ? undefined : formEncode(params || {}, '', []).join('&')
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data?.error?.message || `Stripe ${path} failed (${r.status})`);
  return data;
}

export async function subscriptionRowForUser(userId) {
  const rows = await supabaseAdmin(`subscriptions?user_id=eq.${userId}&select=*`);
  return rows?.[0] || null;
}

export async function upsertSubscription(row) {
  return supabaseAdmin('subscriptions', {
    method: 'POST',
    prefer: 'resolution=merge-duplicates,return=representation',
    body: { ...row, updated_at: new Date().toISOString() }
  });
}
