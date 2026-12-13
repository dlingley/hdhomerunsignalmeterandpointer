import React, { useEffect, useState } from 'react';
import { Box, Button, TextField, MenuItem, Typography } from '@mui/material';
import { sensorAngle, snapshot, turn, degrees } from '../heading';

export default function Compass({ target, label, frequency, declination, onHeading, rows }) {
  const [enabled, setEnabled] = useState(false);
  const [sensor, setSensor] = useState(null);
  const [note, setNote] = useState('');
  const [input, setInput] = useState('');
  const [source, setSource] = useState('manual-true');
  const [override, setOverride] = useState('');
  const valid = val => val.trim() !== '' && Number(val) >= 0 && Number(val) < 360;
  useEffect(() => { setOverride(''); }, [frequency]);
  const aim = Number.isFinite(target) ? target : valid(override) ? Number(override) : null;
  const raw = enabled ? sensor : valid(input) ? Number(input) : null;
  const mode = enabled ? 'sensor' : source;

  async function enable() {
    try {
      const api = window.DeviceOrientationEvent;
      if (!api || (api.requestPermission && await api.requestPermission(true) !== 'granted')) {
        setNote('Compass unavailable. Check motion permissions or enter a heading below.');
        return;
      }
      setNote('Waiting for an absolute compass reading…');
      setEnabled(true);
    } catch { setNote('Compass permission denied. Enter a heading manually.'); }
  }

  useEffect(() => {
    if (!enabled) return;
    let last = 0, filtered;
    const receive = e => {
      const angle = sensorAngle(e);
      if (angle === null) return;
      last = Date.now();
      if (Math.abs(e.beta || 0) > 25 || Math.abs(e.gamma || 0) > 25) {
        setNote('Lay the phone flat for a reading.');
        setSensor(null);
        filtered = undefined;
        return;
      }
      filtered = filtered === undefined ? angle : filtered + 0.25 * turn(filtered, angle);
      setSensor(degrees(filtered));
      setNote('');
    };
    const reset = () => { setSensor(null); filtered = undefined; };
    const timer = setInterval(() => {
      if (Date.now() - last > 5000) {
        reset();
        setNote('No fresh compass reading. Check phone sensors or switch to manual.');
      }
    }, 5000);
    window.addEventListener('deviceorientationabsolute', receive);
    window.addEventListener('deviceorientation', receive);
    document.addEventListener('visibilitychange', reset);
    return () => {
      clearInterval(timer);
      window.removeEventListener('deviceorientationabsolute', receive);
      window.removeEventListener('deviceorientation', receive);
      document.removeEventListener('visibilitychange', reset);
    };
  }, [enabled]);

  useEffect(() => {
    onHeading(snapshot(raw, mode, declination, aim, frequency));
  }, [raw, mode, declination, aim, frequency, onHeading]);

  const current = snapshot(raw, mode, declination, aim, frequency);
  const heading = current?.trueHeading;
  const diff = Number.isFinite(heading) && Number.isFinite(aim) ? Math.round(turn(heading, aim)) : null;
  return <Box sx={{ p: 1.5, mb: 1, border: 1, borderColor: 'divider', borderRadius: 2 }}>
    <Typography variant="subtitle1">Compass · {label}</Typography>
    <Typography variant="body2">Hold the phone flat, top edge pointing out from the front of the loops. Stand clear of metal. The VHF bar runs across that direction.</Typography>
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, my: 1 }}>
      <Box aria-hidden sx={{ width: 60, height: 60, flexShrink: 0, border: 2, borderRadius: '50%', display: 'grid', placeItems: 'center', color: 'primary.main' }}>
        <span style={{ display: 'block', fontSize: 36, transform: 'rotate(' + (diff || 0) + 'deg)' }}>{diff === null ? '–' : '↑'}</span>
      </Box>
      <Box>
        <Typography fontWeight={600}>{heading != null ? heading + '° true' : current ? current.raw + '° magnetic' : 'Heading —'}
          {' · '}{Number.isFinite(aim) ? 'Target ' + degrees(aim) + '° true' : 'No target yet'}</Typography>
        <Typography>{diff === null ? 'Find towers above or enter a true bearing.' : Math.abs(diff) <= 3 ? '✓ Within 3°' : 'Turn ' + Math.abs(diff) + '° ' + (diff > 0 ? 'right' : 'left')}</Typography>
      </Box>
    </Box>
    {window.isSecureContext ? <Button variant="outlined" onClick={() => {
      if (enabled) { setEnabled(false); setSensor(null); setNote(''); } else enable();
    }}>{enabled ? 'Use manual heading' : 'Enable phone compass'}</Button> :
      <Typography variant="body2">Live compass requires HTTPS. You can enter a phone compass reading here.</Typography>}
    {note && <Typography variant="body2">{note}</Typography>}
    <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', mt: 1.5 }}>
      {!enabled && <>
        <TextField label="Heading °" size="small" type="number" value={input} error={!!input && !valid(input)}
          sx={{ width: 115 }} onChange={e => setInput(e.target.value)} />
        <TextField select size="small" label="North" value={source} onChange={e => setSource(e.target.value)}>
          <MenuItem value="manual-true">True</MenuItem><MenuItem value="manual-magnetic">Magnetic</MenuItem>
        </TextField>
      </>}
      {!Number.isFinite(target) && <TextField size="small" label="Target ° true" type="number" sx={{ width: 130 }}
        value={override} error={!!override && !valid(override)} onChange={e => setOverride(e.target.value)} />}
    </Box>
    {mode !== 'manual-true' && <Typography variant="caption">{Number.isFinite(declination) ?
      'Magnetic correction ' + declination.toFixed(1) + '°' : 'Run a tower search to convert magnetic readings to true north.'}</Typography>}
    <Box sx={{ mt: 1, display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(125px,1fr))', gap: 0.5 }}>
      {rows.map(r => <Typography key={r.tuner} variant="body2">{r.label} · {r.status?.lock ? r.status.snq + '% quality' : 'No lock'}</Typography>)}
    </Box>
    <Typography variant="caption">Wiring tests save the heading at the moment you start recording.</Typography>
  </Box>;
}
