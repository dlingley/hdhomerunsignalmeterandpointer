import { aim, element } from '../antennaGuide';
import React, { useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import { Alert, Box, Button, Card, CardContent, CircularProgress, FormControl, InputLabel, MenuItem, Select, TextField, Typography } from '@mui/material';
import { Marker, MapContainer, Polyline, Popup, TileLayer, useMap } from 'react-leaflet';
import { Line } from 'react-chartjs-2';
import { divIcon } from 'leaflet';
import 'leaflet/dist/leaflet.css';

const stationName = s => {
  const major = s.virtual || (s.channels || s.savedChannels)?.[0]?.number.split('.')[0];
  return major ? `${s.call} ${major}` : s.call;
};
const stationLabel = s => `${stationName(s)} · RF ${s.rf} · ${s.distanceKm.toFixed(1)} km`;
const channelList = channels => channels.map(ch => `${ch.number} ${ch.name || ''}`).join(' · ');
const status = s => s.channels ? '✓ My channels' : s.reference ? '★ Try' : '○ Other';
const markerIcons = {};
function markerIcon(kind, active = false) {
  const key = kind + active;
  const [symbol, background, radius] = {
    home: ['H', '#382062', '50%'], current: ['✓', '#005a91', '4px'],
    try: ['★', '#ffcf46', '50%'], other: ['○', '#ffffff', '50%']
  }[kind];
  const ink = kind === 'home' || kind === 'current' ? '#fff' : '#111';
  const size = active ? 30 : kind === 'other' ? 16 : 23;
  if (!markerIcons[key]) markerIcons[key] = divIcon({
    className: 'pointing-marker', iconSize: [size, size],
    html: `<span style="display:grid;place-items:center;box-sizing:border-box;width:100%;height:100%;font:bold ${size - 6}px/1 sans-serif;background:${background};color:${ink};border:2px solid #111;border-radius:${radius};box-shadow:0 0 0 2px white${active ? ',0 0 0 5px black' : ''}">${symbol}</span>`
  });
  return markerIcons[key];
}

function FitMap({ home, stations }) {
  const map = useMap();
  useEffect(() => {
    const points = [[home.lat, home.lon], ...stations.map(s => [s.lat, s.lon])];
    if (points.length === 1) map.setView(points[0], 10);
    else map.fitBounds(points, { padding: [25, 25], maxZoom: 11 });
  }, [map, home, stations]);
  return null;
}

function compass(bearing) {
  return ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(bearing / 45) % 8];
}

function errorText(error) {
  return error.response?.data?.error || 'Request failed. Check your connection and try again.';
}

export default function PointingHelper({ mount, setBearings }) {
  const [address, setAddress] = useState('');
  const [latitude, setLatitude] = useState('');
  const [longitude, setLongitude] = useState('');
  const [matched, setMatched] = useState('');
  const [home, setHome] = useState(null);
  const [stations, setStations] = useState([]);
  const [selectedId, setSelectedId] = useState('');
  const [profile, setProfile] = useState(null);
  const [antennaHeight, setAntennaHeight] = useState('3');
  const [busy, setBusy] = useState(false);
  const [profileBusy, setProfileBusy] = useState(false);
  const [error, setError] = useState('');
  const [profileError, setProfileError] = useState('');
  const [tileError, setTileError] = useState(false);
  const [filter, setFilter] = useState('all');
  const current = useMemo(() => stations.filter(s => s.channels), [stations]);
  const suggestions = useMemo(() => stations.filter(s => s.reference)
    .sort((a, b) => a.distanceKm - b.distanceKm), [stations]);
  const visible = filter === 'mine' ? current : filter === 'try' ? suggestions : stations;
  const selected = visible.find(s => s.id === selectedId) || visible[0];

  const sites = useMemo(() => {
    const groups = new Map();
    for (const station of visible) {
      const key = `${station.lat},${station.lon}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(station);
    }
    return Array.from(groups.values());
  }, [visible]);

  const findStations = async (point) => {
    setHome(null);
    setBearings({});
    setStations([]);
    setSelectedId('');
    setFilter('all');
    setProfile(null);
    setTileError(false);
    const response = await axios.post('/api/pointing/stations', { home: point });
    setHome(point);
    setStations(response.data.stations);
    // Keep only matched bearings in memory when the guide is collapsed.
    const directions = { declination: response.data.declination };
    for (const station of response.data.stations) {
      for (const channel of station.channels || []) {
        directions[station.frequencyMHz + '/' + channel.number] = station.bearing;
      }
    }
    setBearings(directions);
    setSelectedId(response.data.stations.find(s => s.channels)?.id || '');
  };

  const handleAddress = async (event) => {
    event.preventDefault();
    setError('');
    setMatched('');
    setHome(null);
    setBearings({});
    setStations([]);
    setSelectedId('');
    setFilter('all');
    setBusy(true);
    try {
      const { data } = await axios.post('/api/pointing/geocode', { address });
      setLatitude(String(data.lat));
      setLongitude(String(data.lon));
      setMatched(data.matchedAddress);
      await findStations({ lat: data.lat, lon: data.lon });
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const handleCoordinates = async (event) => {
    event.preventDefault();
    setError('');
    setMatched('');
    if (!latitude.trim() || !longitude.trim()) {
      setError('Enter both latitude and longitude.');
      return;
    }
    setBusy(true);
    try {
      await findStations({ lat: Number(latitude), lon: Number(longitude) });
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    setProfile(null);
    setProfileError('');
    if (!selected || !home) return undefined;
    const controller = new AbortController();
    setProfileBusy(true);
    axios.post('/api/pointing/profile', {
      home, tower: { lat: selected.lat, lon: selected.lon }
    }, { signal: controller.signal }).then(({ data }) => {
      setProfile(data.points);
    }).catch(err => {
      if (!axios.isCancel(err)) setProfileError(errorText(err));
    }).finally(() => {
      if (!controller.signal.aborted) setProfileBusy(false);
    });
    return () => controller.abort();
  }, [home, selected]);

  const analysis = useMemo(() => {
    if (!profile || !selected) return null;
    const receiverHeight = Number(antennaHeight);
    const canCompare = antennaHeight !== '' && Number.isFinite(receiverHeight) && receiverHeight >= 0 && receiverHeight <= 100 && selected.heightM;
    const first = profile[0].elevationM;
    const last = profile[profile.length - 1].elevationM;
    const distance = profile[profile.length - 1].distanceKm * 1000;
    let maxExcess = -Infinity;
    const apparentGround = profile.map(p => {
      const x = p.distanceKm * 1000;
      return p.elevationM + x * (distance - x) / (2 * 6371008.8 * 4 / 3);
    });
    const line = canCompare ? profile.map((p, index) => {
      const fraction = p.distanceKm * 1000 / distance;
      const height = first + receiverHeight + fraction * (last + selected.heightM - first - receiverHeight);
      if (index > 0 && index < profile.length - 1) maxExcess = Math.max(maxExcess, apparentGround[index] - height);
      return height;
    }) : null;
    return { apparentGround, line, maxExcess, canCompare };
  }, [profile, selected, antennaHeight]);

  const chartData = profile && analysis ? {
    labels: profile.map(p => p.distanceKm.toFixed(1)),
    datasets: [
      { label: 'Ground elevation', data: profile.map(p => p.elevationM), borderColor: '#65ceff', backgroundColor: 'rgba(101,206,255,.2)', fill: true, pointRadius: 0 },
      ...(analysis.canCompare ? [
        { label: 'Ground + Earth curvature', data: analysis.apparentGround, borderColor: '#ffd166', borderDash: [4, 4], pointRadius: 0 },
        { label: 'Approximate antenna path', data: analysis.line, borderColor: '#ffffff', borderDash: [12, 3, 2, 3], pointRadius: 0 }
      ] : [])
    ]
  } : null;

  const freeSpaceDbm = selected?.erpKw && selected.distanceKm > 0
    ? 10 * Math.log10(selected.erpKw * 1000) + 30 + 2.15 -
      (32.44 + 20 * Math.log10(selected.frequencyMHz) + 20 * Math.log10(selected.distanceKm))
    : null;

  return (
    <Card sx={{ mb: 2 }}>
      <CardContent>
        <Typography variant="h6">U.S. antenna pointing guide</Typography>
        <Typography variant="body2" sx={{ mb: 1 }}>
          Enter an address or coordinates, choose a station, then point your antenna in the indicated true compass direction.
          Adjust slowly while watching symbol quality and SNR.
        </Typography>
        <Alert severity="info" sx={{ mb: 2 }}>
          Address lookup sends your address to the U.S. Census Bureau. Tower and terrain lookups send coordinates to the FCC and Open-Meteo, respectively.
          Map tiles are requested from OpenStreetMap. These services require internet access.
        </Alert>
        <Box component="form" onSubmit={handleAddress} sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, mb: 1 }}>
          <TextField label="U.S. street address, city, state or ZIP" value={address} onChange={e => setAddress(e.target.value)} size="small" sx={{ flex: '1 1 270px' }} />
          <Button type="submit" variant="contained" disabled={busy || !address.trim()}>Find address and towers</Button>
        </Box>
        <Box component="form" onSubmit={handleCoordinates} sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, mb: 1 }}>
          <TextField label="Latitude" value={latitude} onChange={e => setLatitude(e.target.value)} size="small" sx={{ flex: '1 1 130px' }} />
          <TextField label="Longitude" value={longitude} onChange={e => setLongitude(e.target.value)} size="small" sx={{ flex: '1 1 130px' }} />
          <Button type="submit" variant="outlined" disabled={busy}>Find towers at coordinates</Button>
        </Box>
        {busy && <CircularProgress size={24} />}
        {error && <Alert severity="error" sx={{ mb: 1 }}>{error}</Alert>}
        {matched && <Typography variant="body2">Census match: {matched}. Verify this is the intended address.</Typography>}
        {home && <>
          <Typography variant="body2" sx={{ my: 1 }}>
            {current.reduce((n, s) => n + s.channels.length, 0)} lineup channels matched to {current.length} of {stations.length} licensed transmitters within 160 km.
          </Typography>
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
            {[
              ['all', 'All towers', stations], ['mine', '✓ My channels only', current], ['try', '★ Good-day picks', suggestions]
            ].map(([key, label, list]) => (
              <Button key={key} size="small" disabled={!list.length} aria-pressed={filter === key}
                variant={filter === key ? 'contained' : 'outlined'} onClick={() => {
                  setFilter(key);
                  setSelectedId(list.find(s => s.id === selected?.id)?.id || list[0]?.id || '');
                }}>{label} ({list.length})</Button>
            ))}
          </Box>
          <Typography variant="body2" sx={{ my: 1 }}>
            H Home · ✓ In lineup · ★ Worth trying · ○ Other · Double outline marks your selection
          </Typography>
          {!current.length && <Alert severity="info">No lineup matches. Check that your HDHomeRun is online and has a saved lineup.</Alert>}
          {filter !== 'mine' && suggestions.length > 0 && <Box sx={{ mb: 1.5 }}>
            <Typography variant="subtitle2">Worth trying on good days</Typography>
            <Typography variant="body2">
              These are in the tuner’s extended list, within 25° of a lineup tower and at most 1.6 times as far away.
              Entries may be old or disabled. Terrain, interference and weather can affect reception.
            </Typography>
            {suggestions.map(s => <Button key={s.id} size="small" sx={{ display: 'block', textAlign: 'left', textTransform: 'none' }}
              onClick={() => setSelectedId(s.id)}>
              ★ {stationLabel(s)} · {Math.round(s.bearing)}° true · {Math.round(s.reference.offset)}° from {s.reference.call}
            </Button>)}
          </Box>}
          {tileError && <Alert severity="warning">Some map tiles could not be loaded. Check your internet connection.</Alert>}
          <MapContainer center={[home.lat, home.lon]} zoom={9} scrollWheelZoom={false} style={{ height: 350, width: '100%', zIndex: 0 }}>
            <TileLayer url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" attribution="&copy; OpenStreetMap contributors"
              eventHandlers={{ tileerror: () => setTileError(true) }} />
            <FitMap home={home} stations={visible} />
            <Marker position={[home.lat, home.lon]} icon={markerIcon('home')} title="Home"><Popup>Your location</Popup></Marker>
            {sites.map(site => {
              const first = site[0];
              const active = site.some(s => s.id === selected?.id);
              const preferred = site.find(s => s.channels) || site.find(s => s.reference) || first;
              const kind = preferred.channels ? 'current' : preferred.reference ? 'try' : 'other';
              return (
                <Marker key={first.id} position={[first.lat, first.lon]} icon={markerIcon(kind, active)}
                  title={site.map(s => stationName(s) + ' ' + status(s)).join(', ')}
                  zIndexOffset={active ? 1000 : kind === 'other' ? 0 : 500}
                  eventHandlers={{ click: () => { if (!active) setSelectedId(preferred.id); } }}>
                  <Popup>{site.map(s => (
                    <button key={s.id} type="button" style={{ display: 'block', cursor: 'pointer' }}
                      onClick={() => setSelectedId(s.id)}>{status(s)} · {stationName(s)} · RF {s.rf}</button>
                  ))}</Popup>
                </Marker>
              );
            })}
            {selected && <Polyline positions={[[home.lat, home.lon], [selected.lat, selected.lon]]} interactive={false} pathOptions={{ color: '#28204f', weight: 4, dashArray: '10 5' }} />}
          </MapContainer>
          {stations.length > 0 && <>
            <FormControl fullWidth size="small" sx={{ mt: 2 }}>
              <InputLabel id="pointing-station-label">Station</InputLabel>
              <Select labelId="pointing-station-label" label="Station" value={selected?.id || ''} renderValue={() => selected ? stationLabel(selected) : ""} onChange={e => setSelectedId(e.target.value)}>
                {visible.map(s => <MenuItem key={s.id} value={s.id}>{status(s)} · {stationLabel(s)}{s.scan && ` · Strength ${s.scan.strength}% · Quality ${s.scan.quality}%`}</MenuItem>)}
              </Select>
            </FormControl>
            {selected && <>
              <Typography variant="subtitle2" sx={{ mt: 1 }}>{status(selected)} · {stationName(selected)}</Typography>
              {selected.channels && <Typography variant="body2">{channelList(selected.channels)}</Typography>}
              {selected.scan && <Typography variant="body2">
                Last scan · Strength {selected.scan.strength}% · Quality {selected.scan.quality}%
              </Typography>}
              {selected.savedChannels && <Typography variant="body2">
                Extended list only · {channelList(selected.savedChannels)}
              </Typography>}
              <Typography variant="h6" sx={{ mt: 1 }}>
                Aim {Math.round(selected.bearing)}° true ({compass(selected.bearing)})
              </Typography>
              <Typography variant="body2">
                {element(selected.frequencyMHz, mount)} · {aim(selected.frequencyMHz, selected.bearing, mount)}
              </Typography>
              <Typography variant="body2">
                {stationName(selected)} · {selected.distanceKm.toFixed(1)} km · RF {selected.rf} ({selected.frequencyMHz} MHz center) ·
                FCC maximum ERP {selected.erpKw ? `${selected.erpKw} kW` : 'unavailable'}
                {selected.directional ? ' (directional transmitter)' : ''}.
                True north differs from magnetic north; account for your local magnetic declination.
              </Typography>
              {freeSpaceDbm !== null && <Typography variant="body2" sx={{ mt: 1 }}>
                Ideal free-space reference: {freeSpaceDbm.toFixed(1)} dBm at an isotropic receiving antenna.
                This uses frequency, distance and maximum ERP, not a reception prediction: actual power can be much lower due to transmitter direction,
                terrain, buildings, trees, antenna gain, cable loss and interference.
              </Typography>}
              <Typography variant="caption" display="block" sx={{ mt: 2 }}>
                Elevation data from <a style={{ color: 'inherit' }} href="https://open-meteo.com/">Open-Meteo</a> (Copernicus DEM)
              </Typography>
              <Typography variant="subtitle1">Ground profile: your location to {stationName(selected)}</Typography>
              <TextField label="Your antenna height above ground (m)" type="number" size="small" value={antennaHeight}
                onChange={e => setAntennaHeight(e.target.value)} inputProps={{ min: 0, max: 100, step: 0.5 }} sx={{ my: 1, width: 260 }} />
              {profileBusy && <Typography variant="body2">Loading elevation samples…</Typography>}
              {profileError && <Alert severity="error">{profileError}</Alert>}
              {chartData && <>
                <Box sx={{ height: 260 }}>
                  <Line data={chartData} options={{
                    responsive: true, maintainAspectRatio: false, animation: false,
                    scales: { x: { title: { display: true, text: 'Distance from your location (km)' }, ticks: { maxTicksLimit: 8 } },
                      y: { title: { display: true, text: 'Elevation above sea level (m)' } } }
                  }} />
                </Box>
                <Typography variant="body2" sx={{ mt: 1 }}>
                  {analysis.canCompare
                    ? analysis.maxExcess > 0
                      ? `Sampled terrain rises about ${Math.ceil(analysis.maxExcess)} m above the approximate direct path.`
                      : 'No sampled terrain crosses the approximate direct path.'
                    : 'Enter a height from 0 to 100 m; a path comparison also requires FCC transmitter height.'}
                  {' '}The 31 ground samples and approximate 4/3-Earth curvature omit trees, buildings, diffraction and Fresnel clearance;
                  obstructions between samples can be missed. Use the live meter to confirm reception.
                </Typography>
              </>}
            </>}
          </>}
        </>}
      </CardContent>
    </Card>
  );
}
