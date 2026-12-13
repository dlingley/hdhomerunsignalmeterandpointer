import NetworkHealth from './NetworkHealth';
import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { Alert, Checkbox, FormControlLabel, Box, Button, Card, CardContent, LinearProgress, MenuItem, TextField, Typography } from '@mui/material';

const stamp = run => new Date(run.started).toLocaleString();
const delta = n => (n > 0 ? '+' : '') + Number(n.toFixed(1));

function describe(h) {
  if (!h) return 'No heading recorded';
  const north = h.trueHeading == null ? h.raw + '° magnetic' : h.trueHeading + '° true';
  return north + (h.source === 'sensor' ? ' · Phone' : ' · Manual') +
    (h.target == null ? '' : ' · Target ' + h.target + '° true') +
    (h.frequency ? ' · ' + h.frequency / 1e6 + ' MHz' : '');
}

function Results({ run, base }) {
  const old = base?.channels || [];
  const missing = old.filter(a => !run.channels.some(b => b.frequency === a.frequency));
  return <>
    <Typography variant="body2" sx={{ overflowWrap: 'anywhere' }}>{run.notes}</Typography>
    <Typography variant="body2">Heading · {describe(run.heading)}</Typography>
    {base && <Typography variant="body2">Reference · {describe(base.heading)}</Typography>}
    <NetworkHealth network={run.network} previous={base?.network} />
    {base && <Typography variant="body2" sx={{ mt: 1 }}>Changes from {base.name} in percentage points. {base.notes}</Typography>}
    {run.channels.map(row => {
      const before = old.find(b => b.frequency === row.frequency);
      const partial = row.count !== run.total || (before && before.count !== base.total);
      const metric = key => row[key] + '%' + (before ? ' (' + delta(row[key] - before[key]) + ')' : '');
      const change = !before ? '' : row.clean > before.clean ? '↑ More clean samples'
        : row.clean < before.clean ? '↓ Fewer clean samples'
        : row.lock === 0 ? '× No lock' : 'Same clean rate';
      return <Box key={row.frequency} sx={{ borderTop: 1, borderColor: 'divider', mt: 1, pt: 1 }}>
        <Typography variant="subtitle2">{row.label} · {row.frequency / 1e6} MHz · {row.count}/{run.total} samples</Typography>
        <Typography variant="body2">Clean {metric('clean')} · Locked {metric('lock')}</Typography>
        <Typography variant="body2">Quality {metric('quality')} · Low {metric('minimum')} · Strength {metric('strength')}</Typography>
        {base && <Typography variant="body2" fontWeight={600}>{before ? change : 'New frequency'}</Typography>}
        {partial && <Typography variant="body2">Incomplete coverage. Check tuning and network before comparing.</Typography>}
      </Box>;
    })}
    {missing.length > 0 && <Alert severity="warning">Missing from this run: {missing.map(r => r.label).join(', ')}</Alert>}
    <Typography variant="caption" component="p" sx={{ mt: 1 }}>Clean means locked with 100% symbol quality. Quality and strength are averages. Low is the lowest quality recorded. Missing samples are excluded.</Typography>
  </>;
}

export default function RunHistory({ heading, device, count, busy, state, refresh }) {
  const [name, setName] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [streamTest, setStreamTest] = useState(false);
  const [saving, setSaving] = useState(false);
  const [runId, setRunId] = useState('');
  const [baseId, setBaseId] = useState('');
  const [open, setOpen] = useState(false);
  const { history, active } = state;
  const run = history.find(r => r.id === runId) || history[0];
  const base = history.find(r => r.id === baseId) || history[history.length - 1];
  useEffect(() => {
    if (!active) return;
    setOpen(true);
  }, [active?.name]);

  async function start() {
    setSaving(true);
    setError('');
    try {
      await axios.post('/api/runs', { name, notes, device, count, streamTest, heading });
      setStreamTest(false);
      setName('');
      setNotes('');
      setRunId('');
      await refresh();
    } catch (err) {
      setError(err.response?.data?.error || 'Could not start the measurement.');
    } finally { setSaving(false); }
  }
  function picker(label, value, select) {
    return <TextField fullWidth select size="small" label={label} value={value.id}
      onChange={e => select(e.target.value)} sx={{ my: 1 }}>
      {history.map(r => <MenuItem value={r.id} key={r.id} sx={{ whiteSpace: 'normal', overflowWrap: 'anywhere' }}>
        {r.name} · {stamp(r)}
      </MenuItem>)}
    </TextField>;
  }
  return <Card sx={{ mb: 1.5 }}>
    <Button fullWidth aria-expanded={open} onClick={() => setOpen(!open)}>
      {open ? '−' : '+'} Wiring tests & network health · {history.length} saved {active ? '· Recording ' + active.count + '/' + active.duration : ''}
    </Button>
    {open && <CardContent sx={{ pt: 0.5 }}>
      {active ? <>
        <Typography>{active.name} · {active.count} of {active.duration} samples</Typography>
        <LinearProgress variant="determinate" value={100 * active.count / active.duration} />
        <Typography variant="body2">{active.count === active.duration ? 'Finishing network checks… ' : ''}Keep wiring and tuning unchanged. This computer continues recording if your phone sleeps.</Typography>
      </> : <>
        <TextField fullWidth size="small" label="Run name" placeholder="B · Basement without booster"
          inputProps={{ maxLength: 80 }} value={name} onChange={e => setName(e.target.value)} sx={{ my: 1 }} />
        <TextField fullWidth size="small" label="Wiring and placement notes" multiline maxRows={4} inputProps={{ maxLength: 500 }}
          value={notes} onChange={e => setNotes(e.target.value)} sx={{ mb: 1 }} />
        <Typography variant="subtitle2">Network health</Typography>
        <Typography variant="body2">Every run measures ping and packet loss between the server and HDHomeRun.</Typography>
        <FormControlLabel control={<Checkbox checked={streamTest} onChange={e => setStreamTest(e.target.checked)} />}
          label="Also stream TV on available locked tuners" />
        {streamTest && <Typography variant="body2" sx={{ mb: 1 }}>Uses available tuners for about a minute. Avoid starting recordings during the test. No video is saved.</Typography>}
        <Typography variant="body2" sx={{ mb: 1 }}>{heading ? describe(heading) : "No heading yet. Set one in Compass below."}</Typography>
        <Button variant="contained" disabled={busy || saving || !name.trim() || !count} onClick={start}>Record 60 seconds</Button>
      </>}
      {(error || state.error) && <Alert severity="warning">{error || state.error}</Alert>}
      {run && <Box sx={{ mt: 1 }}>
        {picker('View run', run, setRunId)}
        {history.length > 1 && picker('Compare with', base, setBaseId)}
        <Results run={run} base={run === base ? null : base} />
      </Box>}
    </CardContent>}
  </Card>;
}
