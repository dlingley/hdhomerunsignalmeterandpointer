import React from 'react';
import { Box, Typography } from '@mui/material';

const rate = rows => rows.reduce((sum, row) => sum + row.mbps, 0).toFixed(2);
const value = (n, unit) => n == null ? '—' : n + unit;

export default function NetworkHealth({ network, previous }) {
  if (!network) return <Typography variant="body2">No network readings saved for this run.</Typography>;
  const { ping, streams, load } = network;
  const done = streams.filter(row => !row.skipped);
  const prior = previous?.streams.filter(row => !row.skipped);
  return <Box sx={{ my: 1, p: 1.5, bgcolor: 'background.default', borderRadius: 1 }}>
    <Typography variant="subtitle2">Network health · Tuner to app server</Typography>
    <Typography variant="body2">{ping
      ? `Ping replies ${ping.received}/${ping.sent} · Loss ${ping.loss}% · Average ${value(ping.average, ' ms')} · Max ${value(ping.max, ' ms')}`
      : 'Ping unavailable. Check server ping support.'}</Typography>
    {load && <>
      <Typography variant="body2" fontWeight={600} sx={{ mt: 1 }}>
        {done.length ? `${done.length} simultaneous streams · ${rate(done)} Mbps combined · ${done.reduce((n,r) => n + r.gaps, 0)} gaps over 500 ms` : 'No streams completed'}
      </Typography>
      {streams.map(row => <Typography key={row.index} variant="body2">
        {row.number} · {row.skipped || `${row.mbps} Mbps · Start ${row.startupMs} ms · Longest gap ${row.maxGapMs} ms · ${row.gaps} over 500 ms`}
        {row.restoreFailed && ' · Check tuner selection'}
      </Typography>)}
      <Typography variant="caption">Only locked lineup channels on free tuners are tested. Bitrate depends on the broadcast. Gaps measure incoming data, not visible playback freezes.</Typography>
    </>}
    {previous && <Typography variant="body2" sx={{ mt: 1 }}>
      Reference · {value(previous.ping?.average, ' ms average')} · {value(previous.ping?.loss, '% loss')}
      {prior.length ? ` · ${prior.length} streams · ${rate(prior)} Mbps · ${prior.reduce((n,r) => n + r.gaps, 0)} gaps over 500 ms` : ' · No completed streams'}
    </Typography>}
  </Box>;
}
