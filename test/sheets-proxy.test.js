'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const handler = require('../api/sheets');

function createResponse() {
  return {
    headers: {},
    statusCode: 200,
    payload: null,
    setHeader(name, value) { this.headers[name] = value; },
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.payload = payload; return this; }
  };
}

test('Vercel proxy preserves debtNote in createOrder requests', async (context) => {
  const originalFetch = global.fetch;
  const originalUrl = process.env.GOOGLE_SCRIPT_URL;
  const originalToken = process.env.GOOGLE_SCRIPT_TOKEN;
  context.after(() => {
    global.fetch = originalFetch;
    if (originalUrl === undefined) delete process.env.GOOGLE_SCRIPT_URL;
    else process.env.GOOGLE_SCRIPT_URL = originalUrl;
    if (originalToken === undefined) delete process.env.GOOGLE_SCRIPT_TOKEN;
    else process.env.GOOGLE_SCRIPT_TOKEN = originalToken;
  });

  process.env.GOOGLE_SCRIPT_URL = 'https://script.example.test/exec';
  process.env.GOOGLE_SCRIPT_TOKEN = 'test-token';
  let forwardedBody;
  global.fetch = async (_url, options) => {
    forwardedBody = JSON.parse(options.body);
    return {
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ ok: true, order: { id: 'TRX-1' } })
    };
  };

  const response = createResponse();
  await handler({
    method: 'POST',
    query: {},
    body: {
      action: 'createOrder',
      payment: 'Hutang',
      debtNote: 'Budi - Kelas 7A',
      items: [{ id: 'M01', qty: 1 }]
    }
  }, response);

  assert.equal(response.statusCode, 200);
  assert.deepEqual(forwardedBody, {
    action: 'createOrder',
    payment: 'Hutang',
    debtNote: 'Budi - Kelas 7A',
    items: [{ id: 'M01', qty: 1 }],
    token: 'test-token'
  });
});

test('Vercel proxy preserves combo selections in createOrder requests', async (context) => {
  const originalFetch = global.fetch;
  const originalUrl = process.env.GOOGLE_SCRIPT_URL;
  const originalToken = process.env.GOOGLE_SCRIPT_TOKEN;
  context.after(() => {
    global.fetch = originalFetch;
    if (originalUrl === undefined) delete process.env.GOOGLE_SCRIPT_URL;
    else process.env.GOOGLE_SCRIPT_URL = originalUrl;
    if (originalToken === undefined) delete process.env.GOOGLE_SCRIPT_TOKEN;
    else process.env.GOOGLE_SCRIPT_TOKEN = originalToken;
  });

  process.env.GOOGLE_SCRIPT_URL = 'https://script.example.test/exec';
  process.env.GOOGLE_SCRIPT_TOKEN = 'test-token';
  let forwardedBody;
  global.fetch = async (_url, options) => {
    forwardedBody = JSON.parse(options.body);
    return {
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ ok: true, order: { id: 'TRX-C1' } })
    };
  };

  const response = createResponse();
  await handler({
    method: 'POST',
    query: {},
    body: {
      action: 'createOrder',
      payment: 'Cash',
      debtNote: '',
      items: [{
        type: 'combo', comboId: 'C01', qty: 1,
        selections: { drink: ['M08'] }
      }]
    }
  }, response);

  assert.equal(response.statusCode, 200);
  assert.deepEqual(forwardedBody, {
    action: 'createOrder',
    payment: 'Cash',
    debtNote: '',
    items: [{
      type: 'combo', comboId: 'C01', qty: 1,
      selections: { drink: ['M08'] }
    }],
    token: 'test-token'
  });
});

test('Vercel proxy allows and forwards cancelOrder with the server token', async (context) => {
  const originalFetch = global.fetch;
  const originalUrl = process.env.GOOGLE_SCRIPT_URL;
  const originalToken = process.env.GOOGLE_SCRIPT_TOKEN;
  context.after(() => {
    global.fetch = originalFetch;
    if (originalUrl === undefined) delete process.env.GOOGLE_SCRIPT_URL;
    else process.env.GOOGLE_SCRIPT_URL = originalUrl;
    if (originalToken === undefined) delete process.env.GOOGLE_SCRIPT_TOKEN;
    else process.env.GOOGLE_SCRIPT_TOKEN = originalToken;
  });

  process.env.GOOGLE_SCRIPT_URL = 'https://script.example.test/exec';
  process.env.GOOGLE_SCRIPT_TOKEN = 'test-token';
  let forwardedBody;
  global.fetch = async (_url, options) => {
    forwardedBody = JSON.parse(options.body);
    return {
      ok: true,
      status: 200,
      text: async () => JSON.stringify({
        ok: true,
        order: { id: 'TRX-1', status: 'cancelled' }
      })
    };
  };

  const response = createResponse();
  await handler({
    method: 'POST',
    query: {},
    body: {
      action: 'cancelOrder',
      id: 'TRX-1',
      cancelReason: 'Salah input',
      cancelDetail: ''
    }
  }, response);

  assert.equal(response.statusCode, 200);
  assert.deepEqual(forwardedBody, {
    action: 'cancelOrder',
    id: 'TRX-1',
    cancelReason: 'Salah input',
    cancelDetail: '',
    token: 'test-token'
  });
});

test('Vercel proxy allows and forwards settleDebt with the server token', async (context) => {
  const originalFetch = global.fetch;
  const originalUrl = process.env.GOOGLE_SCRIPT_URL;
  const originalToken = process.env.GOOGLE_SCRIPT_TOKEN;
  context.after(() => {
    global.fetch = originalFetch;
    if (originalUrl === undefined) delete process.env.GOOGLE_SCRIPT_URL;
    else process.env.GOOGLE_SCRIPT_URL = originalUrl;
    if (originalToken === undefined) delete process.env.GOOGLE_SCRIPT_TOKEN;
    else process.env.GOOGLE_SCRIPT_TOKEN = originalToken;
  });

  process.env.GOOGLE_SCRIPT_URL = 'https://script.example.test/exec';
  process.env.GOOGLE_SCRIPT_TOKEN = 'test-token';
  let forwardedBody;
  global.fetch = async (_url, options) => {
    forwardedBody = JSON.parse(options.body);
    return {
      ok: true,
      status: 200,
      text: async () => JSON.stringify({
        ok: true,
        order: { id: 'TRX-1', debtStatus: 'paid' }
      })
    };
  };

  const response = createResponse();
  await handler({
    method: 'POST',
    query: {},
    body: { action: 'settleDebt', id: 'TRX-1' }
  }, response);

  assert.equal(response.statusCode, 200);
  assert.deepEqual(forwardedBody, {
    action: 'settleDebt',
    id: 'TRX-1',
    token: 'test-token'
  });
});
