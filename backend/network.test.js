const test = require('node:test');
const assert = require('node:assert/strict');
const { parsePing, streamTest } = require('./network');

test('ping distinguishes missing tools, total loss and partial replies', () => {
  assert.equal(parsePing(''), null);
  assert.deepEqual(parsePing('120 packets transmitted, 0 received'), {
    sent: 120, received: 0, loss: 100, average: null, max: null
  });
  assert.deepEqual(parsePing('120 packets transmitted, 119 received\nrtt min/avg/max/mdev = 2.1/4.5/12.6/1.1 ms'), {
    sent: 120, received: 119, loss: 0.8, average: 4.5, max: 12.6
  });
});

test('network test skips a busy tuner without starting a stream', async t => {
  const request = t.mock.method(global, 'fetch');
  const device = { getStatusCommand: (_, i, key) =>
    ({ lockkey: 'none', target: 'rtp', status: 'ch=auto:503000000 lock=8vsb' })[key] };
  const row = await streamTest(device, '127.0.0.1', 1, { number: '41.1', frequency: 503000000 }, 60);
  assert.ok(row.skipped);
  assert.equal(request.mock.callCount(), 0);
});
