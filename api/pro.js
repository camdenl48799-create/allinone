// ALLINONE Pro payments ($10/month) through Stripe.
//
// Secret settings (add them in Vercel → Project → Settings → Environment Variables):
//   STRIPE_SECRET_KEY  your Stripe secret key (starts with sk_test_ or sk_live_)
//   STRIPE_PRICE_ID    the price ID of the "ALLINONE Pro" monthly price (starts with price_)
//   SITE_URL           optional, e.g. https://your-site.vercel.app
//
// Chats never come here. This only talks to Stripe about subscriptions.
// One route, three jobs (POST JSON { action }):
//   checkout  → a Stripe payment page link
//   status    → is this person Pro? (by session_id after paying, or by their Pro code)
//   portal    → a Stripe page to manage or cancel the subscription

'use strict';

const STRIPE = 'https://api.stripe.com/v1';
const CODE_RE = /^cus_[A-Za-z0-9]{6,40}$/;
const SESSION_RE = /^cs_(test|live)_[A-Za-z0-9]{10,120}$/;
const PRO_STATUSES = ['active', 'trialing', 'past_due'];

function form(obj) {
  return Object.keys(obj).map((k) => encodeURIComponent(k) + '=' + encodeURIComponent(obj[k])).join('&');
}

async function stripe(method, path, body) {
  const res = await fetch(STRIPE + path, {
    method,
    headers: {
      Authorization: 'Bearer ' + String(process.env.STRIPE_SECRET_KEY).trim(),
      'Content-Type': 'application/x-www-form-urlencoded'
    },
    body: body ? form(body) : undefined
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error((data.error && data.error.message) || 'Stripe error');
    err.status = res.status;
    throw err;
  }
  return data;
}

function siteUrl(req) {
  if (process.env.SITE_URL) return process.env.SITE_URL.replace(/\/+$/, '');
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').replace(/[^A-Za-z0-9.:-]/g, '');
  const local = /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host);
  return (local ? 'http://' : 'https://') + host;
}

async function proFor(customer) {
  const subs = await stripe('GET', '/subscriptions?' + form({ customer, status: 'all', limit: 10 }));
  const live = (subs.data || []).filter((s) => PRO_STATUSES.indexOf(s.status) !== -1);
  if (!live.length) return { active: false, code: customer };
  const s = live[0];
  return {
    active: true,
    code: customer,
    status: s.status,
    renews: s.current_period_end || (s.items && s.items.data && s.items.data[0] && s.items.data[0].current_period_end) || null,
    canceling: !!s.cancel_at_period_end
  };
}

module.exports = async function proRoute(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  // Setup check: open /api/pro?check in a browser. Shows only setting NAMES and yes/no,
  // never the secret values, so it's safe to look at or screenshot.
  if (req.method === 'GET' && /[?&]check\b/.test(String(req.url || ''))) {
    const names = Object.keys(process.env).filter((k) => /stripe|price/i.test(k)).sort();
    const shape = (v) => {
      v = String(v || '');
      if (!v) return 'empty';
      const t = v.trim();
      const start = (t.match(/^[a-z]+_(live|test)_|^[a-z]+_/) || ['?'])[0];
      return 'starts with ' + start + (t !== v ? ' (has extra spaces)' : '');
    };
    return res.status(200).json({
      ok: !!(String(process.env.STRIPE_SECRET_KEY || '').trim() && String(process.env.STRIPE_PRICE_ID || '').trim()),
      vercelEnvironment: process.env.VERCEL_ENV || 'unknown',
      deployment: process.env.VERCEL_URL || 'unknown',
      gitBranch: process.env.VERCEL_GIT_COMMIT_REF || 'unknown',
      gitRepo: [process.env.VERCEL_GIT_REPO_OWNER, process.env.VERCEL_GIT_REPO_SLUG].filter(Boolean).join('/') || 'unknown',
      STRIPE_SECRET_KEY: shape(process.env.STRIPE_SECRET_KEY),
      STRIPE_PRICE_ID: shape(process.env.STRIPE_PRICE_ID),
      settingNamesWithStripeOrPrice: names.map((n) => JSON.stringify(n))
    });
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed.' });
  }
  // Say which setting is missing (just the name, never the value) so it's easy to fix.
  const missing = ['STRIPE_SECRET_KEY', 'STRIPE_PRICE_ID'].filter((k) => !String(process.env[k] || '').trim());
  if (missing.length) {
    return res.status(503).json({ error: 'ALLINONE Pro is not set up yet.', notReady: true, missing });
  }
  const key = process.env.STRIPE_SECRET_KEY.trim();
  if (!/^(sk|rk)_(live|test)_/.test(key)) {
    return res.status(503).json({ error: 'ALLINONE Pro is not set up yet.', notReady: true, problem: 'STRIPE_SECRET_KEY should start with sk_live_ or sk_test_' });
  }
  if (!/^price_/.test(process.env.STRIPE_PRICE_ID.trim())) {
    return res.status(503).json({ error: 'ALLINONE Pro is not set up yet.', notReady: true, problem: 'STRIPE_PRICE_ID should start with price_' });
  }

  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { body = {}; } }
  body = body || {};

  try {
    if (body.action === 'checkout') {
      const site = siteUrl(req);
      const session = await stripe('POST', '/checkout/sessions', {
        mode: 'subscription',
        'line_items[0][price]': String(process.env.STRIPE_PRICE_ID).trim(),
        'line_items[0][quantity]': 1,
        allow_promotion_codes: 'true',
        success_url: site + '/?pro=success&session_id={CHECKOUT_SESSION_ID}',
        cancel_url: site + '/?pro=cancel'
      });
      return res.status(200).json({ url: session.url });
    }

    if (body.action === 'status') {
      let customer = null;
      if (body.session_id) {
        if (!SESSION_RE.test(body.session_id)) return res.status(400).json({ error: 'That payment link looks wrong.' });
        const session = await stripe('GET', '/checkout/sessions/' + body.session_id);
        customer = session.customer;
        if (!customer) return res.status(200).json({ active: false });
      } else if (body.code) {
        customer = String(body.code).trim();
        if (!CODE_RE.test(customer)) return res.status(400).json({ error: 'That Pro code doesn\'t look right.' });
      } else {
        return res.status(400).json({ error: 'Missing Pro code.' });
      }
      return res.status(200).json(await proFor(customer));
    }

    if (body.action === 'portal') {
      const customer = String(body.code || '').trim();
      if (!CODE_RE.test(customer)) return res.status(400).json({ error: 'That Pro code doesn\'t look right.' });
      const portal = await stripe('POST', '/billing_portal/sessions', { customer, return_url: siteUrl(req) + '/' });
      return res.status(200).json({ url: portal.url });
    }

    return res.status(400).json({ error: 'Unknown action.' });
  } catch (err) {
    const notFound = err.status === 404 || /No such/.test(err.message);
    const checkout = body.action === 'checkout';
    return res.status(notFound && !checkout ? 404 : 502).json({
      error: notFound && !checkout ? 'We couldn\'t find that Pro code.' : 'Payments are having trouble right now. Try again in a minute.',
      // Stripe's own reason (for example a test price used with a live key). Shown to help fix setup.
      stripe: checkout ? err.message : undefined
    });
  }
};
