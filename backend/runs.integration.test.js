const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

test('named server capture survives a restart, rejects concurrent runs and saves raw readings', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'antenna-test-'));
  process.env.ANTENNA_RUNS_DIR = dir;
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  t.mock.method(require('node:timers/promises'), 'setTimeout', async () => {});
  t.mock.method(global, 'fetch', async () => ({ json: async () => [] }));
  const { runRoutes } = require('./runs');
  const api = { get(_, handler) { this.read = handler; }, post(_, handler) { this.start = handler; } };
  const controller = {
    devices: [{ id: 'demo', ip: '127.0.0.1', online: true }],
    getStatusCommand: async () => 'ch=auto:183000000 lock=8vsb ss=80 snq=60 seq=100'
  };
  const request = { body: { device: 'demo', name: 'Trial A', notes: 'Short coax', count: 1, heading: { raw: 0, source: 'sensor', trueHeading: 355, target: 120, frequency: 183000000 } } };
  const res = { status(code) { this.code = code; return this; }, set() { return this; }, json(data) { return data; } };
  runRoutes(api, controller, async () => ({ ping: { sent: 120 } }));
  api.start(request, res);
  assert.equal(res.code, 202);
  api.start(request, res);
  assert.equal(res.code, 409);
  await new Promise(resolve => setImmediate(resolve));
  runRoutes(api, controller, async () => ({ ping: { sent: 120 } }));
  const { history } = api.read({}, res);
  assert.deepEqual(history[0].heading, request.body.heading);
  assert.equal(history[0].network.ping.sent, 120);
  assert.equal(history[0].name, 'Trial A');
  assert.equal(history[0].channels[0].count, 60);
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, history[0].id + '.json'))).samples.length, 60);
});
