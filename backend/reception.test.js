const test = require('node:test');
const assert = require('node:assert/strict');
const { recent, sample, weather } = require('./reception');

const station = {frequency:183000000,number:'44.1',name:'Example'};
const noop = async () => {};
function fake(fields = {}) {
  const values = {target:'none',lockkey:'none',channel:'none',
    status:'ch=auto:183000000 lock=8vsb ss=82 snq=74 seq=100', ...fields};
  const actions = [];
  const controller = {
    getStatusCommand: async (_,i,key) => values[key],
    setChannel: async (_,i,ch) => {actions.push(ch); values.channel=ch;},
    clearTuner: async () => actions.push('clear')
  };
  return {actions,values,run:(slots=[{}],stop=()=>false,sleep=noop)=>
    sample(controller,'127.0.0.1',station,stop,sleep,async()=>slots)};
}
test('only borrows idle tuners and releases after sampling', async () => {
  const f = fake();
  const result = await f.run();
  assert.equal(result.count,5);
  assert.equal(result.clean,100);
  assert.deepEqual(f.actions,['auto:183000000','clear']);
});
test('busy, reserved, scan and manual slots stay untouched',async()=>{
  for (const fields of [{target:'rtp://host'}, {lockkey:'1'}, {channel:'auto:123'}, {target:null}]) {
    const f=fake(fields);
    assert.equal(await f.run(),null);
    assert.deepEqual(f.actions,[]);
  }
  const f=fake();
  assert.equal(await f.run([{}],()=>true),null);
  assert.equal(await f.run([{Frequency:611000000}]),null);
  assert.deepEqual(f.actions,[]);
});
test('passive channel readings distinguish unlock from no data',async()=>{
  const f=fake({status:'ch=auto:183000000 lock=none ss=6 snq=0 seq=0'});
  const slots=[{Frequency:station.frequency,TargetIP:'tv'}];
  assert.equal((await f.run(slots)).clean,0);
  f.values.status=null;
  assert.equal(await f.run(slots),null);
  assert.deepEqual(f.actions,[]);
});
test('never clears a tuner taken over during a sample',async()=>{
  const f=fake();
  await f.run([{}],()=>false,async()=>{ f.values.target='rtp://tv'; });
  assert.deepEqual(f.actions,['auto:183000000']);
});
test('rolling window omits expired and future rows',()=>{
  const now=90000000;
  assert.deepEqual(recent([{at:0},{at:now},{at:now+1}],now),[{at:now}]);
});
test('weather expires, missing values are not counted as dry',async()=>{
  const now=3600000;
  const current={time:3600,temperature_2m:35,precipitation:0,cloud_cover:92,wind_speed_10m:5};
  const get=async()=>({current});
  const w=await weather({},now,null,get);
  assert.equal(w.rain,0);
  assert.equal(await weather({},now+100,w,noop),w);
  assert.equal(await weather({},now+900000,w,get),null);
  current.precipitation=null;
  assert.equal(await weather({},now,null,get),null);
});

test('hourly schedule survives a restart without repeating a recent check',()=>{
  const { nextCheck } = require('./reception');
  const now = 10000000;
  assert.equal(nextCheck([],now),now);
  assert.equal(nextCheck([{at:now-300000}],now),now+3300000);
  assert.equal(nextCheck([{at:now-7200000}],now),now);
});
