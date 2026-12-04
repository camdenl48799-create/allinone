'use strict';

// Checks api/pro.js without real money: Stripe is replaced with a fake.
const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const route = require('../api/pro.js');

function call(body, method, url) {
  return new Promise((resolve) => {
    const res = {
      headers: {}, code: 200,
      setHeader(k, v) { this.headers[k] = v; },
      status(c) { this.code = c; return this; },
      json(d) { resolve({ code: this.code, data: d }); }
    };
    route({ method: method || 'POST', url: url || '/api/pro', body, headers: { host: 'allinone.test' } }, res);
  });
}

let calls;
function fakeStripe(handler) {
  calls = [];
  global.fetch = async (url, opts) => {
    calls.push({ url, opts });
    const [status, data] = handler(url, opts);
    return { ok: status < 400, status, json: async () => data };
  };
}

describe('ALLINONE Pro payments', () => {
  const realFetch = global.fetch;
  beforeEach(() => { process.env.STRIPE_SECRET_KEY = 'sk_test_x'; process.env.STRIPE_PRICE_ID = 'price_123'; });
  afterEach(() => { global.fetch = realFetch; delete process.env.STRIPE_SECRET_KEY; delete process.env.STRIPE_PRICE_ID; });

  it('says "not set up yet" when the Stripe keys are missing', async () => {
    delete process.env.STRIPE_SECRET_KEY;
    const r = await call({ action: 'checkout' });
    assert.equal(r.code, 503);
    assert.equal(r.data.notReady, true);
    assert.deepEqual(r.data.missing, ['STRIPE_SECRET_KEY']);
  });

  it('spots a key or price pasted in the wrong box', async () => {
    process.env.STRIPE_SECRET_KEY = 'price_oops';
    assert.match((await call({ action: 'checkout' })).data.problem, /STRIPE_SECRET_KEY/);
    process.env.STRIPE_SECRET_KEY = ' sk_live_abc ';
    process.env.STRIPE_PRICE_ID = 'prod_123';
    assert.match((await call({ action: 'checkout' })).data.problem, /STRIPE_PRICE_ID should start with price_/);
  });

  it('passes on Stripe\'s reason when checkout fails (like a test price with a live key)', async () => {
    fakeStripe(() => [400, { error: { message: "No such price: 'price_123'; a similar object exists in test mode" } }]);
    const r = await call({ action: 'checkout' });
    assert.equal(r.code, 502);
    assert.match(r.data.stripe, /test mode/);
  });

  it('setup check shows names and yes/no, never the secret', async () => {
    process.env['STRIPE_SECRET_KEY '] = 'x';
    const r = await call(null, 'GET', '/api/pro?check');
    delete process.env['STRIPE_SECRET_KEY '];
    assert.equal(r.data.ok, true);
    assert.equal(r.data.STRIPE_SECRET_KEY, 'starts with sk_test_');
    assert.ok(r.data.settingNamesWithStripeOrPrice.includes('"STRIPE_SECRET_KEY "'));
    assert.ok(!JSON.stringify(r.data).includes('sk_test_x'));
  });

  it('only accepts POST', async () => {
    assert.equal((await call({}, 'GET')).code, 405);
  });

  it('makes a $10/month checkout page with the right price and return links', async () => {
    fakeStripe(() => [200, { url: 'https://checkout.stripe.com/c/pay/abc' }]);
    const r = await call({ action: 'checkout' });
    assert.equal(r.data.url, 'https://checkout.stripe.com/c/pay/abc');
    const body = decodeURIComponent(calls[0].opts.body);
    assert.match(calls[0].url, /\/checkout\/sessions$/);
    assert.match(body, /mode=subscription/);
    assert.match(body, /line_items\[0\]\[price\]=price_123/);
    assert.match(body, /success_url=https:\/\/allinone\.test\/\?pro=success&session_id=\{CHECKOUT_SESSION_ID\}/);
    assert.equal(calls[0].opts.headers.Authorization, 'Bearer sk_test_x');
  });

  it('turns Pro on after paying (by checkout session)', async () => {
    fakeStripe((url) => url.includes('/checkout/sessions/')
      ? [200, { customer: 'cus_ABC12345' }]
      : [200, { data: [{ status: 'active', current_period_end: 1800000000, cancel_at_period_end: false }] }]);
    const r = await call({ action: 'status', session_id: 'cs_test_abcdefghijklmnop' });
    assert.deepEqual(r.data, { active: true, code: 'cus_ABC12345', status: 'active', renews: 1800000000, canceling: false });
  });

  it('restores Pro with a Pro code, and says no when the plan is canceled', async () => {
    fakeStripe(() => [200, { data: [{ status: 'canceled' }] }]);
    const r = await call({ action: 'status', code: 'cus_ABC12345' });
    assert.equal(r.data.active, false);
  });

  it('rejects codes that are not real Pro codes', async () => {
    fakeStripe(() => [200, {}]);
    assert.equal((await call({ action: 'status', code: '../../v1/charges' })).code, 400);
    assert.equal((await call({ action: 'portal', code: 'hello' })).code, 400);
    assert.equal((await call({ action: 'status', session_id: 'nope' })).code, 400);
    assert.equal(calls.length, 0);
  });

  it('opens the manage-subscription page', async () => {
    fakeStripe(() => [200, { url: 'https://billing.stripe.com/p/session/xyz' }]);
    const r = await call({ action: 'portal', code: 'cus_ABC12345' });
    assert.equal(r.data.url, 'https://billing.stripe.com/p/session/xyz');
    assert.match(decodeURIComponent(calls[0].opts.body), /return_url=https:\/\/allinone\.test\//);
  });

  it('says "couldn\'t find" for an unknown code instead of crashing', async () => {
    fakeStripe(() => [404, { error: { message: 'No such customer: cus_ZZZ999999' } }]);
    const r = await call({ action: 'status', code: 'cus_ZZZ999999' });
    assert.equal(r.code, 404);
    assert.match(r.data.error, /couldn't find/);
  });
});
