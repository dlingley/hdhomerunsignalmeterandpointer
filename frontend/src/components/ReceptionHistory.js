import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { Alert, Box, Button, Card, CardContent, MenuItem, TextField, Typography, Link } from '@mui/material';
import { Line } from 'react-chartjs-2';

const clock = at => new Date(at).toLocaleTimeString([], { hour:'numeric', minute:'2-digit' });
const conditions = w => w ? w.temp+'°F · '+w.rain+' in / 15 min · '+w.clouds+'% cloud · '+w.wind+' mph wind' : 'Weather unavailable';
const rowStyle = { display:'flex', gap:1, alignItems:'center', flexWrap:'wrap', my:1 };

function Stats({ rows, station, interval }) {
  const [hours, setHours] = useState(24);
  const [metric, setMetric] = useState('quality');
  const [overlay, setOverlay] = useState('clouds');
  const weatherMetrics = { clouds:'Cloud cover (%)', rain:'Precipitation (in)', wind:'Wind (mph)', temp:'Temperature (°F)', off:'No overlay' };
  const [selected, setSelected] = useState(null);
  const end = Date.now();
  const start = end - hours * 3600000;
  const checks = rows.filter(r => r.at >= start).map(r => ({
    ...r, channel:r.channels.find(c => c.frequency === station.frequency)
  }));
  const focused = checks.find(r => r.at === selected) || checks.at(-1);
  const samples = checks.filter(r => r.channel);
  const summary = list => {
    const count = list.reduce((s,r) => s+r.channel.count,0);
    const clean = list.reduce((s,r) => s+Math.round(r.channel.clean*r.channel.count/100),0);
    return count ? clean+'/'+count+' clean ('+ +(100*clean/count).toFixed(1)+'%)' : 'No readings';
  };
  const labels = {quality:'Signal quality',clean:'Clean readings',strength:'Strength',symbols:'Symbol quality'};
  const data = [];
  for (const r of checks) {
    const prev = data.at(-1);
    if (prev && r.at-prev.x > 1.5 * interval) data.push({ x:prev.x+interval,y:null });
    data.push({ x:r.at, y:r.channel?.[metric] ?? null, check:r });
  }
  const showWeather = overlay !== 'off' && checks.some(r=>r.weather);
  const weatherLine = {
    label:weatherMetrics[overlay], yAxisID:'weather', borderColor:'#cb791d',borderWidth:2,
    borderDash:[5,4],pointStyle:'rect',pointRadius:2,spanGaps:false,
    data:data.map(p=>({...p,y:p.check?.weather?.[overlay] ?? null}))
  };
  return <>
    <Box sx={rowStyle}>
      <TextField select size="small" label="Metric" value={metric} onChange={e=>setMetric(e.target.value)}>
        {Object.entries(labels).map(([id,label])=><MenuItem key={id} value={id}>{label}</MenuItem>)}
      </TextField>
      <TextField select size="small" label="Window" value={hours} onChange={e=>setHours(+e.target.value)}>
        {[1,6,24].map(h=><MenuItem key={h} value={h}>{h} hours</MenuItem>)}
      </TextField>
      <TextField select size="small" label="Weather · dashed" value={overlay} onChange={e=>setOverlay(e.target.value)}>
        {Object.entries(weatherMetrics).map(([id,label])=><MenuItem key={id} value={id}>{label}</MenuItem>)}
      </TextField>
    </Box>
    <Typography variant="body2">{summary(samples)} · {samples.length} checks with data</Typography>
    <Box sx={{height:185, my:1}}>
      <Line data={{datasets:[{label:labels[metric],data,borderColor:'#398aca',borderWidth:2,
        pointStyle:data.map(p=>p.check?.weather?.rain>0?'triangle':'circle'),
        pointBackgroundColor:data.map(p=>p.check?.weather?.rain>0?'#db8724':'#398aca'),
        pointRadius:data.map(p=>p.check?.weather?.rain>0?5:3),pointHitRadius:10,spanGaps:false}, ...(showWeather?[weatherLine]:[])]}}
        options={{animation:false,maintainAspectRatio:false,scales:{
          x:{type:'linear',min:start,max:end,ticks:{maxTicksLimit:5,callback:clock}},
          y:{min:0,max:100,ticks:{callback:n=>n+'%'}},
          weather:{type:'linear',position:'right',display:showWeather,grid:{drawOnChartArea:false},
            beginAtZero:overlay!=='temp',suggestedMax:overlay==='clouds'?100:overlay==='rain'?0.01:undefined}},
          onClick:(_,points)=>{const r=data[points[0]?.index]?.check; if(r)setSelected(r.at);},
          plugins:{legend:{display:false},tooltip:{callbacks:{
            title:items=>clock(items[0].raw.x),afterLabel:item=>conditions(item.raw.check.weather)
          }}}}} />
    </Box>
    <Typography variant="caption">Solid line · reception (left). Dashed line · weather (right). ▲ Precipitation · ● Dry or unknown. Gaps mean missing data. Tap a point for details.</Typography>
    {focused && <Box sx={{my:1,p:1.5,border:1,borderColor:'divider',borderRadius:2}}>
      <TextField select fullWidth size="small" label="Inspect check" value={focused.at} onChange={e=>setSelected(+e.target.value)}>
        {[...checks].reverse().map(r=><MenuItem key={r.at} value={r.at}>{clock(r.at)} · {r.channel ? r.channel.quality+'% quality' : 'No reading'}</MenuItem>)}
      </TextField>
      {focused.channel && <Typography sx={{mt:1}} variant="body2">{focused.channel.strength}% strength · {focused.channel.minimum}% lowest quality · {summary([focused])}</Typography>}
      <Typography variant="body2">{conditions(focused.weather)}</Typography>
      {selected && <Button size="small" onClick={()=>setSelected(null)}>Follow latest</Button>}
    </Box>}
    <Typography variant="body2">Dry · {summary(samples.filter(r=>r.weather?.rain===0))}</Typography>
    <Typography variant="body2">Precipitation · {summary(samples.filter(r=>r.weather?.rain>0))}</Typography>
    <Typography variant="caption">Weather estimates from <Link href="https://open-meteo.com/">Open-Meteo</Link>. Unknown conditions are excluded from both groups. Differences alone do not establish cause.</Typography>
  </>;
}

export default function ReceptionHistory({ device }) {
  const [state, setState] = useState(null);
  const [open,setOpen] = useState(false);
  const [frequency,setFrequency] = useState(null);
  const [draft,setDraft] = useState(null);
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  useEffect(()=>{
    let active=true;
    const load=()=>axios.get('/api/reception').then(r=>{if(active){setState(r.data);setError(old=>old.startsWith("History unavailable")?"":old);}})
      .catch(()=>{if(active)setError('History unavailable. Retrying…');});
    load();
    const timer=setInterval(load,open?15000:60000);
    return ()=>{active=false;clearInterval(timer);};
  },[open]);
  const station=state?.stations.find(s=>s.frequency===frequency) || state?.stations[0];
  async function configure() {
    setError('');
    try {
      const {data}=await axios.get('/api/devices/'+encodeURIComponent(device)+'/compare');
      setDraft({options:data,frequencies:state.device===device?state.stations.map(s=>s.frequency):data.slice(0,5).map(s=>s.frequency),
        lat:state.location?.lat??'',lon:state.location?.lon??''});
    } catch {setError('Could not retrieve the device lineup.');}
  }
  async function save(enabled, settings) {
    setBusy(true);
    setError('');
    try {
      const location=settings ? (settings.lat==='' && settings.lon==='' ? null :
        {lat:Number(settings.lat),lon:Number(settings.lon)}) : state.location;
      await axios.post('/api/reception',{device,enabled,location,frequencies:settings?.frequencies || state.stations.map(s=>s.frequency)});
      setDraft(null);
      setState((await axios.get('/api/reception')).data);
    } catch {setError('Could not save. Check the lineup, location and device connection.');}
    finally {setBusy(false);}
  }
  return <Card><CardContent sx={{py:1,'&:last-child':{pb:1}}}>
    <Box sx={rowStyle}>
      <Button onClick={()=>setOpen(!open)} aria-expanded={open}>{open?'▾':'▸'} 24-hour reception</Button>
      <Typography variant="body2">{!state?'Loading…':!state.enabled?'Paused':state.running?'Checking '+state.progress:
        state.rows.length?'Last check '+clock(state.rows.at(-1).at):'Waiting for first check'}</Typography>
    </Box>
    {error && <Alert severity="warning">{error}</Alert>}
    {open && state && <>
      <Typography variant="body2">Once an hour while this computer is awake. Five samples per station, using tuned channels or an idle tuner. Works with the app closed.</Typography>
      {state.enabled && state.next && <Typography variant="caption">Next check around {clock(state.next)} · {state.location ? 'Weather near '+state.location.lat+'°, '+state.location.lon+'°' : 'Weather off'}</Typography>}
      {state.error && <Alert severity="info">{state.error}</Alert>}
      {state.device && state.device!==device && <Alert severity="info">Showing history for {state.device}. Changing device replaces this history.</Alert>}
      <Box sx={rowStyle}>
        {station && state.device===device && <Button disabled={busy} onClick={()=>save(!state.enabled)}>{state.enabled?'Pause':'Resume'}</Button>}
        <Button onClick={configure} disabled={busy}>Stations &amp; weather</Button>
      </Box>
      {draft && <Box component="form" onSubmit={e=>{e.preventDefault(); save(true,draft);}}>
        <TextField select fullWidth size="small" label="Broadcasts (1–8)" SelectProps={{multiple:true}} value={draft.frequencies}
          onChange={e=>setDraft({...draft,frequencies:e.target.value})}>
          {draft.options.map(s=><MenuItem key={s.frequency} value={s.frequency}>{s.number} {s.name}</MenuItem>)}
        </TextField>
        <Box sx={rowStyle}>
          {['lat','lon'].map(k=><TextField key={k} size="small" label={k==='lat'?'Latitude':'Longitude'} type="number"
            inputProps={{min:k==='lat'?-90:-180,max:k==='lat'?90:180,step:'any'}} sx={{width:130}}
            value={draft[k]} onChange={e=>setDraft({...draft,[k]:e.target.value})}/>)}
        </Box>
        <Typography variant="body2">Optional coordinates are rounded to 0.1° and sent to Open-Meteo. Leave both blank for no weather. Changing location or device resets the rolling history.</Typography>
        <Button type="submit" disabled={busy || !draft.frequencies.length || draft.frequencies.length>8 || ((draft.lat==='')!==(draft.lon===''))}>Save and start</Button>
        <Button onClick={()=>setDraft(null)}>Cancel</Button>
      </Box>}
      <Box sx={rowStyle}>{state.stations.map(s=><Button key={s.frequency} size="small" variant={station===s?'contained':'outlined'}
        onClick={()=>setFrequency(s.frequency)}>{s.number} {s.name}</Button>)}</Box>
      {station && <Stats key={station.frequency} station={station} rows={state.rows} interval={state.interval}/>}
    </>}
  </CardContent></Card>;
}
