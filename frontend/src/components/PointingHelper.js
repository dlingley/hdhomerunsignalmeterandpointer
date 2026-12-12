import React, { useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import { Alert, Box, Button, Card, CardContent, CircularProgress, FormControl, InputLabel, MenuItem, Select, TextField, Typography } from '@mui/material';
import { CircleMarker, MapContainer, Polyline, Popup, TileLayer, useMap } from 'react-leaflet';
import { Line } from 'react-chartjs-2';
import 'leaflet/dist/leaflet.css';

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

export default function PointingHelper() {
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
  const selected = stations.find(s => s.id === selectedId);

  const findStations = async (point) => {
    setHome(null);
    setStations([]);
    setSelectedId('');
    setProfile(null);
    setTileError(false);
    const response = await axios.post('/api/pointing/stations', { home: point });
    setHome(point);
    setStations(response.data.stations);
    setSelectedId(response.data.stations[0]?.id || '');
  };

  const handleAddress = async (event) => {
    event.preventDefault();
    setError('');
    setMatched('');
    setHome(null);
    setStations([]);
    setSelectedId('');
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
      { label: 'Ground elevation', data: profile.map(p => p.elevationM), borderColor: '#4caf50', backgroundColor: 'rgba(76,175,80,.2)', fill: true, pointRadius: 0 },
      ...(analysis.canCompare ? [
        { label: 'Ground + Earth curvature', data: analysis.apparentGround, borderColor: '#ff9800', borderDash: [4, 4], pointRadius: 0 },
        { label: 'Approximate antenna path', data: analysis.line, borderColor: '#90caf9', pointRadius: 0 }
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
          Address lookup sends your address to the U.S. Census Bureau. Tower and terrain lookups send coordinates to the FCC and USGS;
          map tiles are requested from OpenStreetMap. These services require internet access.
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
            {stations.length} licensed transmitter records within 160 km. Nearby does not necessarily mean receivable.
          </Typography>
          {tileError && <Alert severity="warning">Some map tiles could not be loaded. Check your internet connection.</Alert>}
          <MapContainer center={[home.lat, home.lon]} zoom={9} scrollWheelZoom={false} style={{ height: 350, width: '100%', zIndex: 0 }}>
            <TileLayer url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" attribution="&copy; OpenStreetMap contributors"
              eventHandlers={{ tileerror: () => setTileError(true) }} />
            <FitMap home={home} stations={stations} />
            <CircleMarker center={[home.lat, home.lon]} radius={8} pathOptions={{ color: '#1976d2' }}><Popup>Your location</Popup></CircleMarker>
            {stations.map(station => (
              <CircleMarker key={station.id} center={[station.lat, station.lon]} radius={station.id === selectedId ? 8 : 5}
                pathOptions={{ color: station.id === selectedId ? '#ff9800' : '#d32f2f' }}
                eventHandlers={{ click: () => setSelectedId(station.id) }}>
                <Popup>{station.call}, RF {station.rf}</Popup>
              </CircleMarker>
            ))}
            {selected && <Polyline positions={[[home.lat, home.lon], [selected.lat, selected.lon]]} pathOptions={{ color: '#ff9800' }} />}
          </MapContainer>
          {stations.length > 0 && <>
            <FormControl fullWidth size="small" sx={{ mt: 2 }}>
              <InputLabel id="pointing-station-label">Station</InputLabel>
              <Select labelId="pointing-station-label" label="Station" value={selectedId} onChange={e => setSelectedId(e.target.value)}>
                {stations.map(s => <MenuItem key={s.id} value={s.id}>{s.call} — RF {s.rf}{s.virtual ? ` (virtual ${s.virtual})` : ''} — {s.distanceKm.toFixed(1)} km</MenuItem>)}
              </Select>
            </FormControl>
            {selected && <>
              <Typography variant="h6" sx={{ mt: 1 }}>
                Aim {Math.round(selected.bearing)}° true ({compass(selected.bearing)})
              </Typography>
              <Typography variant="body2">
                {selected.call} · {selected.distanceKm.toFixed(1)} km · RF {selected.rf} ({selected.frequencyMHz} MHz center) ·
                FCC maximum ERP {selected.erpKw ? `${selected.erpKw} kW` : 'unavailable'}
                {selected.directional ? ' (directional transmitter)' : ''}.
                True north differs from magnetic north; account for your local magnetic declination.
              </Typography>
              {freeSpaceDbm !== null && <Typography variant="body2" sx={{ mt: 1 }}>
                Ideal free-space reference: {freeSpaceDbm.toFixed(1)} dBm at an isotropic receiving antenna.
                This uses frequency, distance and maximum ERP, not a reception prediction: actual power can be much lower due to transmitter direction,
                terrain, buildings, trees, antenna gain, cable loss and interference.
              </Typography>}
              <Typography variant="subtitle1" sx={{ mt: 2 }}>Ground profile: your location to {selected.call}</Typography>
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
