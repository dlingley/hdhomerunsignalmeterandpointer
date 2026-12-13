const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { isIPv4 } = require('node:net');
const { setTimeout: wait } = require('node:timers/promises');
const { reading, summarize } = require('./runs');
const { rankBroadcasts } = require('./compare');

const minute = 60000;
const interval = 60 * minute;
function nextCheck(rows, now) {
  const last = rows.at(-1)?.at;
  return last <= now ? Math.max(now, last + interval) : now;
}
const recent = (rows, now) => rows.filter(r => r.at > now - 1440 * minute && r.at <= now);

async function getJSON(url) {
  const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(5000) });
  if (!response.ok) throw Error('Endpoint unavailable');
  return response.json();
}

async function weather(location, now, cached, get = getJSON) {
  if (!location) return null;
  const fresh = w => w && w.at <= now && now - w.at < 15 * minute;
  if (fresh(cached)) return cached;
  const query = new URLSearchParams({
    latitude: location.lat, longitude: location.lon, timeformat: 'unixtime',
    current: 'temperature_2m,precipitation,cloud_cover,wind_speed_10m',
    temperature_unit: 'fahrenheit', precipitation_unit: 'inch', wind_speed_unit: 'mph'
  });
  const { current: c } = await get('https://api.open-meteo.com/v1/forecast?' + query);
  const w = { at: c.time * 1000, temp: c.temperature_2m, rain: c.precipitation,
    clouds: c.cloud_cover, wind: c.wind_speed_10m };
  return Object.values(w).every(Number.isFinite) && fresh(w) ? w : null;
}

// Observe existing channels, including live TV. Only borrow an untuned slot.
async function sample(controller, ip, station, stop, sleep = wait, get = getJSON) {
  const slots = await get('http://' + ip + '/status.json');
  const freq = station.frequency;
  let index = slots.findIndex(s => s.Frequency === freq);
  const borrowed = index < 0;
  const check = key => controller.getStatusCommand(ip, index, key);
  async function available(channel) {
    const [target, lock, tuned] = await Promise.all(['target','lockkey','channel'].map(check));
    return target === 'none' && lock === 'none' && tuned === channel;
  }
  const channel = 'auto:' + freq;
  if (borrowed) {
    index = slots.findIndex(s => !s.Frequency && !s.TargetIP && !s.VctNumber);
    if (index < 0 || stop() || !await available('none') || stop()) return null;
    await controller.setChannel(ip, index, channel);
  }
  const samples = [];
  try {
    if (borrowed) await sleep(3000);
    for (let i = 0; i < 5; i++) {
      if (i) await sleep(1000);
      const row = reading(await check('status'));
      if (row?.frequency !== freq) break;
      samples.push({ readings: [row] });
    }
    if (!samples.length) return null;
    return { ...summarize(samples, [station])[0], at: Date.now() };
  } finally {
    if (borrowed && !stop() && await available(channel) && !stop()) await controller.clearTuner(ip, index);
  }
}

function receptionRoutes(app, controller, recording) {
  const dir = process.env.ANTENNA_RUNS_DIR || path.join(os.homedir(), '.local/share/antenna-runs');
  const file = path.join(dir, 'reception.json');
  let state = { enabled: false, stations: [], rows: [], location: null };
  if (fs.existsSync(file)) state = JSON.parse(fs.readFileSync(file, 'utf8'));
  let running = false, error = '', progress = '', next = nextCheck(state.rows, Date.now()), revision = 0;
  function commit(value) {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    fs.writeFileSync(file + '.tmp', JSON.stringify(value), { mode: 0o600 });
    fs.renameSync(file + '.tmp', file);
    state = value;
  }
  const device = id => controller.devices.find(d => d.id === id && d.online && isIPv4(d.ip));
  // A manual retune takes ownership even if it selects the same frequency.
  app.use('/api/devices', (req, res, done) => {
    if (req.method === 'POST' || req.path.includes('/scan/')) revision++;
    done();
  });
  async function tick() {
    const now = Date.now();
    if (running || !state.enabled || now < next) return;
    if (recording()) { next = now + 15000; return; }
    running = true;
    const start = state, token = revision;
    const stop = () => state !== start || token !== revision || recording();
    next = now + interval;
    error = '';
    try {
      if (!device(start.device)) await controller.discoverDevices(true);
      const tuner = device(start.device);
      if (!tuner) throw Error('Device offline');
      const ip = tuner.ip;
      const scan = await getJSON('http://' + ip + '/lineup_status.json');
      if (scan.ScanInProgress) { error = 'Channel scan in progress'; return; }
      const conditions = await weather(start.location, now, start.rows.at(-1)?.weather).catch(() => null);
      const channels = [];
      for (const station of start.stations) {
        if (state !== start) return;
        progress = station.number;
        const result = await sample(controller, ip, station, stop).catch(() => null);
        if (result) channels.push(result);
      }
      if (state !== start) return;
      const row = { at: now, weather: conditions, channels };
      commit({ ...start, rows: [...recent(start.rows, now), row] });
      if (channels.length < start.stations.length) error = 'Some stations unavailable or tuners busy';
    } catch (err) {
      error = 'Check skipped. Verify device connection and storage.';
      console.warn('Reception history:', err.message);
    } finally { running = false; progress = ''; }
  }
  app.get('/api/reception', (req, res) => {
    res.set('Cache-Control','no-store').json({ ...state, rows: recent(state.rows, Date.now()),
      running, progress, error, interval, next: state.enabled ? next : null });
  });
  app.post('/api/reception', async (req, res) => {
    const { enabled, device: id, frequencies, location } = req.body || {};
    const tuner = device(id);
    if (typeof enabled !== 'boolean' || !tuner || !Array.isArray(frequencies) ||
        frequencies.length < 1 || frequencies.length > 8 || new Set(frequencies).size !== frequencies.length ||
        (location != null && !(Number.isFinite(location.lat) && Math.abs(location.lat) <= 90 &&
          Number.isFinite(location.lon) && Math.abs(location.lon) <= 180))) return res.sendStatus(400);
    try {
      const list = enabled ? rankBroadcasts(await getJSON('http://' + tuner.ip + '/lineup.json?tuning')) : state.stations;
      const stations = frequencies.map(f => list.find(x => x.frequency === f));
      if (stations.some(s => !s)) return res.sendStatus(400);
      const point = location ? { lat: +location.lat.toFixed(1), lon: +location.lon.toFixed(1) } : null;
      const same = state.device === id && JSON.stringify(point) === JSON.stringify(state.location);
      commit({ enabled, device: id, stations, location: point, rows: same ? recent(state.rows, Date.now()) : [] });
      next = Date.now();
      error = '';
      res.sendStatus(204);
      tick();
    } catch { res.sendStatus(503); }
  });
  setInterval(tick, 10000).unref();
  setTimeout(tick, 3000).unref();
}
module.exports = { receptionRoutes, recent, sample, weather, nextCheck };
