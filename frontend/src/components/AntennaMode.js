import Compass from './Compass';
import RunHistory from './RunHistory';
import { aim, element } from '../antennaGuide';
import React, { useState, useEffect, useRef } from 'react';
import {
  Box,
  Card,
  CardContent,
  Typography,
  Chip,
  Grid,
  Button, Alert, TextField, MenuItem
} from '@mui/material';
import axios from 'axios';
import { Line } from 'react-chartjs-2';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Legend,
  Filler
} from 'chart.js';

// Register Chart.js components
ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Legend,
  Filler
);

const MAX_DATA_POINTS = 60; // Keep 60 seconds of data

// Convert frequency (in Hz) to broadcast channel number
function frequencyToChannel(freqHz) {
  const freqMhz = freqHz / 1000000;

  // VHF Low (channels 2-6): 54-88 MHz
  if (freqMhz >= 54 && freqMhz <= 88) {
    const vhfLowChannels = [
      { ch: 2, freq: 57 }, { ch: 3, freq: 63 }, { ch: 4, freq: 69 },
      { ch: 5, freq: 79 }, { ch: 6, freq: 85 }
    ];
    let closest = vhfLowChannels[0];
    let minDiff = Math.abs(freqMhz - closest.freq);
    for (const ch of vhfLowChannels) {
      const diff = Math.abs(freqMhz - ch.freq);
      if (diff < minDiff) {
        minDiff = diff;
        closest = ch;
      }
    }
    return closest.ch;
  }

  // VHF High (channels 7-13): 174-216 MHz
  if (freqMhz >= 174 && freqMhz <= 216) {
    const channel = Math.round((freqMhz - 177) / 6) + 7;
    return Math.max(7, Math.min(13, channel));
  }

  // UHF (channels 14-36): 470-608 MHz (post-repack)
  if (freqMhz >= 470 && freqMhz <= 608) {
    const channel = Math.round((freqMhz - 473) / 6) + 14;
    return Math.max(14, Math.min(36, channel));
  }

  return null; // Unknown frequency range
}

// Format channel display - convert frequency format to channel number
function formatChannelDisplay(channelStr) {
  if (!channelStr || channelStr === 'none') {
    return 'Not tuned';
  }

  // Check for frequency format (e.g., "auto6t:605028615")
  const freqMatch = channelStr.match(/:(\d{8,})/);
  if (freqMatch) {
    const freqHz = parseInt(freqMatch[1]);
    const channel = frequencyToChannel(freqHz);
    if (channel) {
      return `Channel ${channel}`;
    }
  }

  // Standard format (e.g., "auto:4" -> "Channel 4")
  const channelMatch = channelStr.match(/(?:auto:)?(\d+)/);
  if (channelMatch) {
    return `Channel ${channelMatch[1]}`;
  }

  return channelStr; // Fallback to raw format
}

const frequencyOf = status => Number(status?.channel?.split(':')[1]) || 0;
const change = n => n > 0 ? '+' + n : String(n);

function AntennaMode({ device, allTunersData, mount, bearings }) {
  const [heading, setHeading] = useState(null);
  const [options, setOptions] = useState([]);
  const [baseline, setBaseline] = useState({});
  const [pending, setPending] = useState({});
  const [errors, setErrors] = useState({});
  const [focus, setFocus] = useState(0);
  const started = useRef(false);
  const [runs, setRuns] = useState({ history: [], loading: true });
  const recording = Boolean(runs.active);
  const refreshRuns = React.useCallback(async () => {
    try {
      const { data } = await axios.get('/api/runs');
      setRuns(data);
    } catch {
      setRuns(prev => ({ ...prev, error: 'Run history unavailable. Retrying…' }));
    }
  }, []);
  useEffect(() => {
    refreshRuns();
    const timer = setInterval(refreshRuns, recording ? 1500 : 8000);
    return () => clearInterval(timer);
  }, [refreshRuns, recording]);
  const endpoint = '/api/devices/' + encodeURIComponent(device) + '/compare';
  const count = Math.min(4, allTunersData.length);
  const optionFor = status => options.find(o => o.frequency === frequencyOf(status));
  const nameFor = row => optionFor(row.status)?.number || 'Tuner ' + row.tuner;

  useEffect(() => {
    const controller = new AbortController();
    axios.get(endpoint, { signal: controller.signal }).then(({ data }) => {
      setOptions(data);
      if (!data.length) setErrors({ lineup: 'No saved broadcasts. Live monitoring is still available.' });
    }).catch(err => {
      if (!axios.isCancel(err)) setErrors({ lineup: 'Could not read the lineup. Showing live tuner data.' });
    });
    return () => controller.abort();
  }, [endpoint]);

  const tune = React.useCallback(async (index, frequency) => {
    setPending(prev => ({ ...prev, [index]: true }));
    setErrors(prev => ({ ...prev, [index]: '' }));
    try {
      await axios.post(endpoint, { index, frequency });
      setBaseline(prev => ({ ...prev, [index]: null }));
    } catch (err) {
      setErrors(prev => ({ ...prev, [index]: err.response?.status === 409
        ? 'Tuner busy or unavailable. Left unchanged.' : 'Tuning failed. Try again.' }));
    } finally {
      setPending(prev => ({ ...prev, [index]: false }));
    }
  }, [endpoint]);

  useEffect(() => {
    if (started.current || runs.loading) return;
    if (runs.active) { started.current = true; return; }
    if (!count || !options.length) return;
    started.current = true;
    const rows = allTunersData.slice(0, count);
    const ranked = options.filter(o => o.strength !== null).slice(0, count);
    const missing = ranked.filter(o => !rows.some(r => frequencyOf(r.status) === o.frequency));
    const kept = new Set();
    const assignments = rows.map(row => {
      const freq = frequencyOf(row.status);
      if (!kept.has(freq) && ranked.some(o => o.frequency === freq)) {
        kept.add(freq);
        return freq;
      }
      const next = missing.shift();
      if (next) tune(row.tuner, next.frequency);
      return next?.frequency || freq;
    });
    const weak = rows.findIndex((row, i) => assignments[i] === frequencyOf(row.status) && !row.status?.lock);
    setFocus(weak >= 0 ? weak : 0);
  }, [allTunersData, count, options, tune, runs.loading, runs.active]);

  const [historyData, setHistoryData] = useState({});
  const lastChannelRef = useRef({}); // Track last-seen channel per tuner

  // Update history data when new tuner data arrives
  useEffect(() => {
    if (!allTunersData || allTunersData.length === 0) return;

    setHistoryData(prev => {
      const newHistory = { ...prev };

      allTunersData.forEach(({ tuner, status }) => {
        const currentChannel = status?.channel || 'none';
        const lastChannel = lastChannelRef.current[tuner];

        // Reset history if channel changed for this tuner
        if (lastChannel !== undefined && lastChannel !== currentChannel) {
          newHistory[tuner] = {
            signal: [],
            snr: [],
            timestamps: []
          };
        }
        lastChannelRef.current[tuner] = currentChannel;

        if (!newHistory[tuner]) {
          newHistory[tuner] = {
            signal: [],
            snr: [],
            timestamps: []
          };
        }

        const history = newHistory[tuner];
        const now = new Date().toLocaleTimeString();

        // Add new data point
        history.signal.push(status?.ss || 0);
        history.snr.push(status?.snq || 0);
        history.timestamps.push(now);

        // Keep only MAX_DATA_POINTS
        if (history.signal.length > MAX_DATA_POINTS) {
          history.signal.shift();
          history.snr.shift();
          history.timestamps.shift();
        }
      });

      return newHistory;
    });
  }, [allTunersData]);

  const target = allTunersData[focus];
  const mhzOf = status => frequencyOf(status) / 1e6;
  const bearingOf = status => bearings[mhzOf(status) + '/' + optionFor(status)?.number];
  const guidance = aim(mhzOf(target?.status), bearingOf(target?.status), mount);
  const protectedDrops = allTunersData.filter(({ tuner, status }) => {
    const start = baseline[tuner];
    return tuner !== focus && start?.lock && status && start.channel === status.channel &&
      (!status.lock || status.seq < start.seq || status.snq < start.snq - 5);
  });
  const advice = !target?.status ? 'Waiting for the tuner…'
    : protectedDrops.length ? `Back up one step. ${protectedDrops.map(nameFor).join(', ')} lost lock or quality since your live reference.`
    : !target.status.lock ? `${nameFor(target)} has no lock. Rotate 3–5° toward its tower, wait 10 seconds and watch quality. If it stays at zero, try the other side of your starting position.`
    : target.status.seq < 100 ? 'Try a smaller adjustment. Aim for steady 100% symbol quality before optimizing strength.'
    : `${nameFor(target)} is locked. Hold for 15 seconds and watch for symbol errors on the other channels.`;

  const createChartData = (tuner, type) => {
    const history = historyData[tuner];
    if (!history) return null;

    const data = type === 'signal' ? history.signal : history.snr;
    const color = type === 'signal' ? 'rgba(101, 206, 255, 1)' : 'rgba(255, 209, 102, 1)';
    const fillColor = type === 'signal' ? 'rgba(101, 206, 255, 0.1)' : 'rgba(255, 209, 102, 0.1)';

    return {
      labels: history.timestamps,
      datasets: [
        {
          label: type === 'signal' ? 'Signal' : 'SNR',
          data: data,
          borderColor: color,
          borderDash: type === 'signal' ? [] : [7, 4],
          backgroundColor: fillColor,
          borderWidth: 2,
          fill: true,
          tension: 0.4,
          pointRadius: 0
        }
      ]
    };
  };

  const chartOptions = {
    responsive: true,
    maintainAspectRatio: false,
    animation: false,
    scales: {
      y: {
        min: 0,
        max: 100,
        ticks: {
          color: 'rgba(255, 255, 255, 0.7)',
          font: { size: 10 }
        },
        grid: {
          color: 'rgba(255, 255, 255, 0.1)'
        }
      },
      x: {
        display: false
      }
    },
    plugins: {
      legend: {
        display: false
      },
      tooltip: {
        enabled: false
      }
    }
  };

  if (!allTunersData || allTunersData.length === 0) {
    return (
      <Box sx={{ textAlign: 'center', py: 4 }}>
        <Typography variant="body1" color="text.secondary">
          Starting antenna tuning mode...
        </Typography>
      </Box>
    );
  }

  return (
    <Box>
      <Typography variant="h6">Compare reception</Typography>
      <Typography variant="body2" sx={{ mb: 1 }}>
        Opens with up to four distinct broadcasts ranked by saved strength. Busy tuners are skipped.
        Choose a weaker station on any card to replace just that signal.
      </Typography>
      <RunHistory heading={heading} device={device} count={allTunersData.length} state={runs} refresh={refreshRuns}
        busy={runs.loading || Object.values(pending).some(Boolean)} />
      {errors.lineup && <Alert severity="info">{errors.lineup}</Alert>}
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, mb: 1 }}>
        <TextField select size="small" label="Improve" value={target ? focus : 0}
          onChange={e => setFocus(Number(e.target.value))} sx={{ minWidth: 145 }}>
          {allTunersData.map(row => <MenuItem key={row.tuner} value={row.tuner}>{nameFor(row)}</MenuItem>)}
        </TextField>
        <Button variant="contained" disabled={Object.values(pending).some(Boolean)}
          onClick={() => setBaseline(Object.fromEntries(allTunersData.map(r => [r.tuner, r.status])))}>
          {Object.values(baseline).some(Boolean) ? 'Reset live reference' : 'Set live reference'}
        </Button>
      </Box>
      {target && <Compass label={nameFor(target)} frequency={frequencyOf(target.status)}
        target={bearingOf(target.status)} declination={bearings.declination} onHeading={setHeading}
        rows={allTunersData.map(row => ({ ...row, label: nameFor(row) }))} />}
      {guidance && <Box sx={{ mb: 1 }}>
        <Typography variant="subtitle2">{nameFor(target)} · {mhzOf(target.status)} MHz · {element(mhzOf(target.status), mount)}</Typography>
        <Typography variant="body2">{guidance}</Typography>
        {!Number.isFinite(bearingOf(target.status)) && <Typography variant="body2">
          Find towers in the pointing guide above to add true bearings for matched channels.
        </Typography>}
      </Box>}
      <Alert severity={protectedDrops.length ? 'warning' : 'info'} sx={{ mb: 1 }}>
        {advice} {target?.status?.ss >= 70 && !target.status.lock && 'Strength is already high. If rotation fails, try moving the antenna a few inches or switching off nearby electronics one at a time.'}
      </Alert>
      <Typography variant="body2" sx={{ mb: 1 }}>Live reference lasts until you leave this view. Use Wiring tests to save a run.</Typography>
      <Grid container spacing={2}>
        {allTunersData.map(({ tuner, status }) => {
          const station = optionFor(status);
          const start = baseline[tuner];
          return (
          <Grid item xs={12} md={6} key={tuner}>
            <Card>
              <CardContent sx={{ py: 1.5, '&:last-child': { pb: 1.5 } }}>
                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1 }}>
                  <Typography variant="body1" sx={{ fontWeight: 600, fontSize: '0.95rem' }}>
                    {focus === tuner ? '★ Improve · ' : ''}Tuner {tuner}
                  </Typography>
                  <Chip size="small" label={!status ? 'No data' : status.lock ? '✓ Locked' : '× No lock'}
                    color={status?.lock ? 'success' : 'default'} />
                </Box>
                {options.length > 0 && <TextField select fullWidth size="small" label="Broadcast · saved strength"
                  disabled={!!pending[tuner] || !!runs.active || !!runs.loading} value={station?.frequency || ''}
                  onChange={e => { setFocus(tuner); tune(tuner, Number(e.target.value)); }}>
                  {options.map(o => <MenuItem key={o.frequency} value={o.frequency}>
                    {o.number} {o.name} · RF {frequencyToChannel(o.frequency) || '?'} · {o.strength === null ? 'unknown' : o.strength + '%'}
                  </MenuItem>)}
                </TextField>}
                {errors[tuner] && <Alert severity="warning">{errors[tuner]}</Alert>}
                <Typography variant="body2" sx={{ my: 1 }}>
                  {mhzOf(status) > 0 && <strong>
                    {mhzOf(status)} MHz · {element(mhzOf(status), mount)}
                    {Number.isFinite(bearingOf(status)) && ` · ${Math.round(bearingOf(status)) % 360}° true`}
                    <br />
                  </strong>}
                  {station ? 'Also on this signal: ' + (station.channels.filter(c => !c.startsWith(station.number + ' ')).join(' · ') || 'none') : formatChannelDisplay(status?.channel)}
                </Typography>
                <Typography variant="body2" sx={{ mb: 1 }}>
                  Symbols {status ? status.seq + '%' : '—'}
                  {start && status && start.channel === status.channel &&
                    ` · Δ strength ${change(status.ss - start.ss)} · quality ${change(status.snq - start.snq)} · symbols ${change(status.seq - start.seq)}`}
                </Typography>
                <Grid container spacing={1}>
                  <Grid item xs={6}>
                    <Typography variant="caption" sx={{ fontSize: '0.7rem', fontWeight: 500 }}>
                      Strength {status ? status.ss + '%' : '—'}
                    </Typography>
                    <Box sx={{ height: 80, mt: 0.5 }}>
                      {historyData[tuner] && (
                        <Line data={createChartData(tuner, 'signal')} options={chartOptions} />
                      )}
                    </Box>
                  </Grid>

                  <Grid item xs={6}>
                    <Typography variant="caption" sx={{ fontSize: '0.7rem', fontWeight: 500 }}>
                      Quality {status ? status.snq + '%' : '—'}
                    </Typography>
                    <Box sx={{ height: 80, mt: 0.5 }}>
                      {historyData[tuner] && (
                        <Line data={createChartData(tuner, 'snr')} options={chartOptions} />
                      )}
                    </Box>
                  </Grid>
                </Grid>
              </CardContent>
            </Card>
          </Grid>
          );
        })}
      </Grid>
    </Box>
  );
}

export default AntennaMode;
