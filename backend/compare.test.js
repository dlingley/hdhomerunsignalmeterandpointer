const test = require('node:test');
const assert = require('node:assert/strict');
const { hasLock, tuneIfFree } = require('./compare');

test('unlocked and tentative signals do not count as decoded', () => {
  for (const value of ['none', undefined, '(8vsb)']) assert.equal(hasLock(value), false);
  assert.equal(hasLock('8vsb'), true);
});

test('retune only when both target and lock are known to be free', async () => {
  const commands = [];
  for (const [target, lockkey] of [['none','none'], ['rtp','none'], ['none','busy'], [null,'none']]) {
    await tuneIfFree({
      getStatusCommand: (_, i, key) => ({ target, lockkey })[key],
      setChannel: (...args) => commands.push(args)
    }, 'test', 0, 183000000);
  }
  assert.deepEqual(commands, [['test', 0, 'auto:183000000']]);
});

test('ranks distinct broadcasts by saved strength and labels shared streams by main group', () => {
  const { rankBroadcasts } = require('./compare');
  const rows = rankBroadcasts([
    { Frequency: 563000000, GuideNumber: '42.1', SignalStrength: 76 },
    { Frequency: 183000000, GuideNumber: '44.1', SignalStrength: 86 },
    { Frequency: 563000000, GuideNumber: '43.1', SignalStrength: 76 },
    { Frequency: 563000000, GuideNumber: '43.2', SignalStrength: 76 },
    { Frequency: 515000000, GuideNumber: '20.1' }
  ]);
  assert.deepEqual(rows.map(r => r.number), ['44.1', '43.1', '20.1']);
  assert.equal(rows[1].channels.length, 3);
});
