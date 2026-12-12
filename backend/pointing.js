const express = require('express');

const EARTH_KM = 6371.0088;
const RADIUS_KM = 160;
const PROFILE_POINTS = 31;

function validPoint(point) {
  return point && typeof point.lat === 'number' && typeof point.lon === 'number' &&
    Number.isFinite(point.lat) && Number.isFinite(point.lon) &&
    point.lat >= 18 && point.lat <= 72 && point.lon >= -180 && point.lon <= -60;
}

function geometry(a, b) {
  const rad = Math.PI / 180;
  const lat1 = a.lat * rad;
  const lat2 = b.lat * rad;
  const dlon = (b.lon - a.lon) * rad;
  const dlat = lat2 - lat1;
  const h = Math.sin(dlat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dlon / 2) ** 2;
  const angle = 2 * Math.atan2(Math.sqrt(h), Math.sqrt(Math.max(0, 1 - h)));
  const bearing = Math.atan2(Math.sin(dlon) * Math.cos(lat2),
    Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dlon));
  return { distanceKm: EARTH_KM * angle, bearing: (bearing / rad + 360) % 360, angle };
}

function interpolate(a, b, fraction, angle) {
  if (angle < 1e-10) return a;
  const rad = Math.PI / 180;
  const vector = p => [Math.cos(p.lat * rad) * Math.cos(p.lon * rad),
    Math.cos(p.lat * rad) * Math.sin(p.lon * rad), Math.sin(p.lat * rad)];
  const x = vector(a);
  const y = vector(b);
  const wa = Math.sin((1 - fraction) * angle) / Math.sin(angle);
  const wb = Math.sin(fraction * angle) / Math.sin(angle);
  const v = x.map((n, i) => wa * n + wb * y[i]);
  return { lat: Math.atan2(v[2], Math.hypot(v[0], v[1])) / rad, lon: Math.atan2(v[1], v[0]) / rad };
}

function frequency(channel) {
  if (channel >= 2 && channel <= 4) return 57 + 6 * (channel - 2);
  if (channel >= 5 && channel <= 6) return 79 + 6 * (channel - 5);
  if (channel >= 7 && channel <= 13) return 177 + 6 * (channel - 7);
  if (channel >= 14 && channel <= 36) return 473 + 6 * (channel - 14);
  return null;
}

function fromDms(fields) {
  const [hemisphere, d, m, s] = fields;
  if (!['N', 'S', 'E', 'W'].includes(hemisphere) || [d, m, s].some(v => !v || !Number.isFinite(Number(v)))) return null;
  const value = Number(d) + Number(m) / 60 + Number(s) / 3600;
  return hemisphere === 'S' || hemisphere === 'W' ? -value : value;
}

function parseStations(text, home) {
  const stations = [];
  const seen = new Set();
  let records = 0;
  for (const line of text.split(/\r?\n/)) {
    if (!line.startsWith('|')) continue;
    const f = line.split('|').map(v => v.trim());
    if (f.length < 39) continue;
    records++;
    const lat = fromDms(f.slice(19, 23));
    const lon = fromDms(f.slice(23, 27));
    const rf = Number(f[4]);
    const mhz = frequency(rf);
    if (f[9] !== 'LIC' || !f[1] || !mhz || lat === null || lon === null || !validPoint({ lat, lon })) continue;
    const position = { lat, lon };
    const { distanceKm, bearing } = geometry(home, position);
    if (distanceKm > RADIUS_KM + 1) continue;
    const id = `${f[18]}-${rf}-${lat}-${lon}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const power = parseFloat(f[14]);
    const height = parseFloat(f[36]);
    stations.push({
      id, call: f[1], service: f[3], rf, frequencyMHz: mhz, city: f[10], state: f[11],
      virtual: /^\d+$/.test(f[38]) ? Number(f[38]) : null,
      erpKw: Number.isFinite(power) && power > 0 ? power : null,
      heightM: Number.isFinite(height) && height > 0 ? height : null,
      directional: f[5] === 'DA', ...position, distanceKm, bearing
    });
  }
  if (!records && !/(?:0\s+(?:TV\s+)?Records|no\s+(?:matching\s+)?(?:TV\s+)?records)/i.test(text)) {
    throw new Error('FCC station response was not recognized');
  }
  return stations.sort((a, b) => a.distanceKm - b.distanceKm);
}

function dms(value, positive, negative) {
  const n = Math.abs(value);
  const degrees = Math.floor(n);
  const minutes = Math.floor((n - degrees) * 60);
  const seconds = ((n - degrees) * 60 - minutes) * 60;
  return [degrees, minutes, seconds.toFixed(2), value < 0 ? negative : positive];
}

async function request(url, fetchImpl) {
  const response = await fetchImpl(url, { signal: AbortSignal.timeout(15000), headers: { 'User-Agent': 'HDHomeRun-Signal-Pointing-Helper' } });
  if (!response.ok) throw new Error(`External service returned HTTP ${response.status}`);
  return response;
}

function router(fetchImpl = fetch) {
  const api = express.Router();
  api.post('/geocode', async (req, res) => {
    const address = req.body?.address;
    if (typeof address !== 'string' || address.trim().length < 5 || address.length > 300) {
      return res.status(400).json({ error: 'Enter a complete U.S. street address.' });
    }
    try {
      const url = new URL('https://geocoding.geo.census.gov/geocoder/locations/onelineaddress');
      url.search = new URLSearchParams({ address: address.trim(), benchmark: 'Public_AR_Current', format: 'json' });
      const data = await (await request(url, fetchImpl)).json();
      const match = data.result?.addressMatches?.[0];
      if (!match) return res.status(404).json({ error: 'Address not found. Include street, city, and state or ZIP.' });
      const point = { lat: match.coordinates?.y, lon: match.coordinates?.x };
      if (!validPoint(point)) throw new Error('Census returned coordinates outside the supported U.S. area');
      res.json({ ...point, matchedAddress: match.matchedAddress });
    } catch (error) {
      console.error('Address lookup failed:', error.message);
      res.status(502).json({ error: 'Address lookup failed. Check your internet connection and try again.' });
    }
  });

  api.post('/stations', async (req, res) => {
    const home = req.body?.home;
    if (!validPoint(home)) return res.status(400).json({ error: 'Enter valid U.S. coordinates.' });
    try {
      const [latD, latM, latS, ns] = dms(home.lat, 'N', 'S');
      const [lonD, lonM, lonS, ew] = dms(home.lon, 'E', 'W');
      const url = new URL('https://transition.fcc.gov/fcc-bin/tvq');
      url.search = new URLSearchParams({
        call: '', city: '', state: '', arn: '', serv: '', vac: '', freq: '0.0', fre2: '999',
        facid: '', emailaddr: '', class: '', list: '4', size: '9', dist: String(RADIUS_KM),
        dlat2: latD, mlat2: latM, slat2: latS, NS: ns,
        dlon2: lonD, mlon2: lonM, slon2: lonS, EW: ew
      });
      const text = await (await request(url, fetchImpl)).text();
      res.json({ stations: parseStations(text, home), radiusKm: RADIUS_KM });
    } catch (error) {
      console.error('FCC station lookup failed:', error.message);
      res.status(502).json({ error: 'FCC station lookup failed. Please try again later.' });
    }
  });

  api.post('/profile', async (req, res) => {
    const { home, tower } = req.body || {};
    if (!validPoint(home) || !validPoint(tower)) return res.status(400).json({ error: 'Invalid coordinates.' });
    const path = geometry(home, tower);
    if (path.distanceKm < 0.01 || path.distanceKm > RADIUS_KM + 1) {
      return res.status(400).json({ error: 'Choose a tower within the search radius.' });
    }
    try {
      const points = Array.from({ length: PROFILE_POINTS }, (_, i) => {
        const fraction = i / (PROFILE_POINTS - 1);
        return { ...interpolate(home, tower, fraction, path.angle), distanceKm: path.distanceKm * fraction };
      });
      for (let i = 0; i < points.length; i += 5) {
        await Promise.all(points.slice(i, i + 5).map(async point => {
          const url = new URL('https://epqs.nationalmap.gov/v1/json');
          url.search = new URLSearchParams({ x: point.lon, y: point.lat, units: 'Meters', wkid: '4326', includeDate: 'false' });
          const data = await (await request(url, fetchImpl)).json();
          const elevation = Number(data.value);
          if (data.value === null || data.value === '' || !Number.isFinite(elevation) || elevation <= -1000000) {
            throw new Error('Elevation data unavailable for a point');
          }
          point.elevationM = elevation;
        }));
      }
      res.json({ points });
    } catch (error) {
      console.error('Terrain lookup failed:', error.message);
      res.status(502).json({ error: 'Terrain data is unavailable for this path. Please try again later.' });
    }
  });
  return api;
}

module.exports = { router, geometry, interpolate, frequency, parseStations, validPoint };
