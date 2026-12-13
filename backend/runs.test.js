const test = require('node:test');
const assert = require('node:assert/strict');
const { reading, summarize } = require('./runs');
const first = reading('ch=auto:183000000 lock=none ss=80 snq=0 seq=0');
const second = reading('ch=8vsb:183000000 lock=8vsb ss=70 snq=60 seq=100');
test('unlocked signals count, whereas unreadable and idle samples are missing', () => {
  assert.equal(reading(null), null);
  assert.equal(reading('ch=none lock=none ss=0 snq=0 seq=0'), null);
  assert.equal(reading('ch=auto:183000000 lock=8vsb ss=70'), null);
  const [row] = summarize([{ readings: [first,first] }, { readings: [null,second] }, { readings: [null] }], []);
  assert.equal(row.count, 2);
  assert.equal(row.quality, 30);
  assert.equal(row.strength, 75);
  assert.equal(row.minimum, 0);
  assert.equal(row.lock, 50);
  assert.equal(row.clean, 50);
});
test('retunes separate frequencies and symbol errors reduce clean rate', () => {
  const rows = summarize([{ readings: [first] },{ readings: [{ ...second, frequency: 503000000, symbols: 96 }] }], []);
  assert.equal(rows.length, 2);
  assert.equal(rows[1].clean, 0);
  assert.equal(rows[1].lock, 100);
});
