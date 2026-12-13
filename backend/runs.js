const { networkTest } = require('./network');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { randomUUID } = require('node:crypto');
const { isIPv4 } = require('node:net');
const { setTimeout: wait } = require('node:timers/promises');
const { hasLock, rankBroadcasts } = require('./compare');

const directory = process.env.ANTENNA_RUNS_DIR || path.join(os.homedir(), '.local/share/antenna-runs');
const duration = 60;

function reading(line) {
  if (!line) return null;
  const fields = Object.fromEntries(line.trim().split(/\s+/).map(x => x.split('=')));
  const frequency = Number(fields.ch?.split(':')[1]);
  const metrics = [fields.ss, fields.snq, fields.seq].map(Number);
  if (!(frequency >= 1000000) || !fields.lock ||
      metrics.some(n => !Number.isFinite(n) || n < 0 || n > 100)) return null;
  return { frequency, locked: hasLock(fields.lock), strength: metrics[0], quality: metrics[1], symbols: metrics[2] };
}

function summarize(samples, lineup) {
  const groups = new Map();
  for (const { readings } of samples) {
    const seen = new Set();
    for (const row of readings) {
      if (!row || seen.has(row.frequency)) continue;
      seen.add(row.frequency);
      if (!groups.has(row.frequency)) groups.set(row.frequency, []);
      groups.get(row.frequency).push(row);
    }
  }
  return Array.from(groups, ([frequency, rows]) => {
    const channel = lineup.find(ch => ch.frequency === frequency);
    const average = fn => Math.round(rows.reduce((total, row) => total + fn(row), 0) * 10 / rows.length) / 10;
    return {
      frequency, label: channel ? channel.number + ' ' + (channel.name || '') : frequency / 1e6 + ' MHz',
      count: rows.length, strength: average(r => r.strength), quality: average(r => r.quality),
      minimum: Math.min(...rows.map(r => r.quality)), symbols: average(r => r.symbols),
      lock: average(r => r.locked ? 100 : 0),
      clean: average(r => r.locked && r.symbols === 100 ? 100 : 0)
    };
  }).sort((a,b) => a.frequency - b.frequency);
}

function saveRun(meta, samples, lineup) {
  const run = { ...meta, id: randomUUID(), started: samples[0].at, ended: samples.at(-1).at,
    total: samples.length, channels: summarize(samples, lineup) };
  if (!run.channels.length) throw new Error('No tuned channels were measured.');
  fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
  const dest = path.join(directory, run.id + '.json');
  fs.writeFileSync(dest + '.tmp', JSON.stringify({ run, samples }), { mode: 0o600, flag: 'wx' });
  fs.renameSync(dest + '.tmp', dest);
  return run;
}

function runRoutes(app, controller, testNetwork = networkTest) {
  let active = null;
  let error = '';
  const history = [];
  if (fs.existsSync(directory)) {
    for (const file of fs.readdirSync(directory).filter(f => /^[a-f0-9-]{36}\.json$/.test(f))) {
      try {
        const { run } = JSON.parse(fs.readFileSync(path.join(directory, file)));
        if (run?.id && run.started && Array.isArray(run.channels)) history.push(run);
      } catch { console.warn('Unreadable antenna run', file); }
    }
    history.sort((a,b) => Date.parse(b.started) - Date.parse(a.started));
  }

  async function capture(ip, meta, indices, load) {
    const lineup = fetch('http://' + ip + '/lineup.json?tuning', { redirect: 'error', signal: AbortSignal.timeout(4000) })
      .then(res => res.json()).then(rankBroadcasts).catch(() => []);
    const samples = [];
    let network;
    const start = performance.now();
    for (let i = 0; i < duration; i++) {
      await wait(Math.max(0, start + i * 1000 - performance.now()));
      const at = new Date().toISOString();
      const readings = await Promise.all(indices.map(async index =>
        reading(await controller.getStatusCommand(ip, index, 'status'))));
      if (i === 0) {
        network = lineup.then(list => testNetwork(controller, ip, readings, list, duration, load))
          .catch(() => null);
      }
      samples.push({ at, readings });
      active.count = samples.length;
    }
    history.unshift(saveRun({ ...meta, network: await network }, samples, await lineup));
  }

  app.get('/api/runs', (req, res) => {
    return res.set('Cache-Control', 'no-store').json({ active, error, history });
  });
  app.post('/api/runs', (req, res) => {
    if (active) return res.status(409).json({ error: 'A measurement is already running.' });
    const { name, notes = '', device, count } = req.body || {};
    const tuner = controller.devices.find(d => d.id === device && d.online && isIPv4(d.ip));
    if (!tuner || typeof name !== 'string' || !name.trim() || name.length > 80 ||
        typeof notes !== 'string' || notes.length > 500 || !Number.isInteger(count) || count < 1 || count > 8) {
      return res.status(400).json({ error: 'Check the run name and connected tuner.' });
    }
    error = '';
    const load = req.body.streamTest === true;
    active = { name: name.trim(), count: 0, duration, load };
    const meta = { name: active.name, notes: notes.trim(), device };
    const h = req.body.heading;
    const angle = n => Number.isInteger(n) && n >= 0 && n < 360;
    if (h && angle(h.raw) && ['sensor', 'manual-magnetic', 'manual-true'].includes(h.source)) {
      meta.heading = { raw: h.raw, source: h.source, trueHeading: angle(h.trueHeading) ? h.trueHeading : null,
        target: angle(h.target) ? h.target : null, frequency: Number.isInteger(h.frequency) ? h.frequency : null };
    }
    capture(tuner.ip, meta, Array.from({ length: count }, (_, i) => i), load)
      .catch(err => { console.error('Antenna run failed', err.message); error = 'Run failed. Check tuner connection and storage.'; })
      .finally(() => { active = null; });
    res.status(202).json(active);
  });
  return () => Boolean(active);
}

module.exports = { reading, summarize, saveRun, runRoutes };
