const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { router, geometry, interpolate, frequency, parseStations } = require('./pointing');

function record(overrides = {}) {
  const fields = Array(42).fill('');
  Object.entries({
    1: 'TEST-TV', 3: 'DTV', 4: '20', 5: 'DA', 9: 'LIC', 10: 'EXAMPLE',
    11: 'CO', 14: '500. kW', 18: '123', 19: 'N', 20: '39', 21: '45', 22: '0',
    23: 'W', 24: '105', 25: '0', 26: '0', 36: '120.', 38: '7', ...overrides
  }).forEach(([index, value]) => { fields[index] = value; });
  return fields.join('|');
}

test('FCC records preserve licensed station coordinates, channel, power and height', () => {
  const home = { lat: 39.7, lon: -105.1 };
  const stations = parseStations([record(), record(), record({ 9: 'CP', 18: '456' })].join('\n'), home);
  assert.equal(stations.length, 1);
  assert.equal(stations[0].lat, 39.75);
  assert.equal(stations[0].lon, -105);
  assert.equal(stations[0].frequencyMHz, 509);
  assert.equal(stations[0].virtual, 7);
  assert.equal(stations[0].erpKw, 500);
  assert.equal(stations[0].heightM, 120);
  assert.equal(stations[0].directional, true);
  assert.throws(() => parseStations('<html>service unavailable</html>', home), /not recognized/);
});

test('frequency and spherical geometry cover TV bands and path endpoints', () => {
  assert.deepEqual([2, 6, 7, 13, 14, 36, 37].map(frequency), [57, 85, 177, 213, 473, 605, null]);
  const home = { lat: 39.7, lon: -105.1 };
  const tower = { lat: 39.75, lon: -105 };
  const path = geometry(home, tower);
  assert.ok(path.bearing > 0 && path.bearing < 90);
  assert.ok(path.distanceKm > 9 && path.distanceKm < 11);
  assert.ok(Math.abs(interpolate(home, tower, 0, path.angle).lat - home.lat) < 1e-8);
  assert.ok(Math.abs(interpolate(home, tower, 1, path.angle).lon - tower.lon) < 1e-8);
});

test('lookup routes validate data and return a sampled terrain profile', async t => {
  let samples = Array.from({ length: 31 }, (_, i) => 1600.5 + i);
  let terrainRequests = 0;
  const fetchMock = async url => {
    if (url.hostname === 'geocoding.geo.census.gov') return { ok: true, json: async () => ({
      result: { addressMatches: [{ matchedAddress: 'EXAMPLE', coordinates: { x: -105.1, y: 39.7 } }] }
    }) };
    if (url.hostname === 'transition.fcc.gov') return { ok: true, text: async () => record() };
    if (url.hostname === 'api.open-meteo.com') {
      terrainRequests++;
      for (const [key, coord] of [['latitude', 'lat'], ['longitude', 'lon']]) {
        const values = url.searchParams.get(key).split(',').map(Number);
        assert.equal(values.length, 31);
        assert.equal(values[0], home[coord]);
        assert.equal(values[30], tower[coord]);
      }
      return { ok: true, json: async () => ({ elevation: samples }) };
    }
    throw new Error('unexpected service');
  };
  const app = express();
  app.use(express.json());
  app.use('/api/pointing', router(fetchMock, async () => [
    { Frequency: 509000000, GuideNumber: '7.1', GuideName: 'Main' },
    { Frequency: 575000000, GuideNumber: '7.2', GuideName: 'Other RF' },
    { Frequency: 509000000, GuideNumber: '8.1', GuideName: 'Other station' }
  ]));
  const server = await new Promise(resolve => {
    const instance = app.listen(0, '127.0.0.1', () => resolve(instance));
  });
  t.after(() => server.close());
  const post = (path, body) => fetch(`http://127.0.0.1:${server.address().port}/api/pointing/${path}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
  });
  const home = { lat: 39.7, lon: -105.1 };
  const tower = { lat: 39.75, lon: -105 };
  const geocode = await post('geocode', { address: '123 Example St, Denver CO' });
  assert.equal((await geocode.json()).lat, home.lat);
  const stations = await post('stations', { home });
  const [station] = (await stations.json()).stations;
  assert.equal(station.call, 'TEST-TV');
  assert.deepEqual(station.channels, [{ number: '7.1', name: 'Main' }]);
  const result = await post('profile', { home, tower });
  const { points } = await result.json();
  assert.equal(points.length, 31);
  assert.equal(points[0].elevationM, 1600.5);
  assert.ok(points[30].distanceKm > 0);
  assert.equal((await post('profile', { home, tower: { lat: 50, lon: -70 } })).status, 400);
  assert.equal((await post('stations', { home: { lat: '39', lon: -105 } })).status, 400);
  assert.equal(terrainRequests, 1);
  assert.equal(points[30].elevationM, 1630.5);
  samples[12] = null;
  assert.equal((await post('profile', { home, tower })).status, 502);
  samples.pop();
  assert.equal((await post('profile', { home, tower })).status, 502);
});

test('matches streams, keeps saved channels separate and compares directions across north', () => {
  const { matchLineup } = require('./lineup');
  const stations = [
    { call: 'DEMO-CD', frequencyMHz: 503, rf: 19, bearing: 357, distanceKm: 70 },
    { call: 'OTHER', frequencyMHz: 503, rf: 19 },
    { call: 'TEST', frequencyMHz: 213, rf: 13, virtual: 13, bearing: 4, distanceKm: 80 },
    { call: 'FAR', frequencyMHz: 177, rf: 7, virtual: 40, bearing: 4, distanceKm: 140 }
  ];
  matchLineup(stations, [
    { Frequency: 503000000, TransportStreamID: 42, GuideNumber: '41.1', GuideName: 'DEMO', SignalStrength: 92, SignalQuality: 97 },
    { Frequency: 503000000, TransportStreamID: 42, GuideNumber: '42.1', GuideName: 'Shared' },
    { Frequency: 503000000, TransportStreamID: 43, GuideNumber: '9.1', GuideName: 'Unrelated' },
    { Frequency: 213000000, GuideNumber: '13.1', savedOnly: true },
    { Frequency: 177000000, GuideNumber: '40.1', savedOnly: true }
  ]);
  assert.equal(stations[0].channels.length, 2);
  assert.equal(stations[0].scan.quality, 97);
  assert.equal(stations[1].channels, undefined);
  assert.equal(stations[2].reference.offset, 7);
  assert.equal(stations[2].channels, undefined);
  assert.equal(stations[3].reference, undefined);
});
