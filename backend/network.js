const { execFile } = require('node:child_process');
const { setTimeout: wait } = require('node:timers/promises');
const { tuneIfFree } = require('./compare');

function parsePing(output) {
  const counts = output.match(/(\d+) packets transmitted, (\d+) received/);
  if (!counts || !Number(counts[1])) return null;
  const sent = Number(counts[1]), received = Number(counts[2]);
  const times = output.match(/= [\d.]+\/([\d.]+)\/([\d.]+)\//);
  return { sent, received, loss: Math.round(1000 * (sent - received) / sent) / 10,
    average: times ? Number(times[1]) : null, max: times ? Number(times[2]) : null };
}

function ping(ip, seconds) {
  return new Promise(resolve => {
    execFile('ping', ['-n', '-i', '0.5', '-c', String(seconds * 2), '-w', String(seconds + 2), ip],
      { timeout: (seconds + 4) * 1000, env: { ...process.env, LC_ALL: 'C' } },
      (err, stdout) => resolve(parsePing(stdout)));
  });
}

async function measureStream(ip, index, number, seconds) {
  const abort = new AbortController();
  const start = performance.now();
  let first, last, bytes = 0, longest = 0, gaps = 0, complete = false;
  let timer = setTimeout(() => abort.abort(), 6000);
  try {
    const response = await fetch(`http://${ip}:5004/tuner${index}/v${number}`, {
      signal: abort.signal, redirect: 'error'
    });
    if (!response.ok || response.headers.get('X-HDHomeRun-Resource') !== 'tuner' + index) {
      throw new Error('Stream unavailable');
    }
    for await (const chunk of response.body) {
      const now = performance.now();
      if (first === undefined) {
        first = now;
        clearTimeout(timer);
        timer = setTimeout(() => { complete = true; abort.abort(); }, seconds * 1000);
      } else {
        const gap = now - last;
        if (gap > 500) gaps++;
        longest = Math.max(longest, gap);
      }
      last = now;
      bytes += chunk.length;
    }
  } catch (err) {
    if (!abort.signal.aborted) throw err;
  } finally {
    clearTimeout(timer);
    abort.abort();
  }
  if (!complete || !bytes) throw new Error('Incomplete stream');
  const tail = performance.now() - last;
  return { mbps: Math.round(bytes * 8 / seconds / 10000) / 100,
    startupMs: Math.round(first - start), maxGapMs: Math.round(Math.max(longest, tail)),
    gaps: gaps + Number(tail > 500) };
}

async function streamTest(controller, ip, index, channel, seconds) {
  const row = { index, number: channel.number };
  const get = key => controller.getStatusCommand(ip, index, key);
  const [lock, target, status] = await Promise.all(['lockkey','target','status'].map(get));
  if (lock !== 'none' || target !== 'none' || !status?.includes(':' + channel.frequency + ' ')) {
    return { ...row, skipped: 'Busy, unavailable or retuned' };
  }
  try {
    Object.assign(row, await measureStream(ip, index, channel.number, seconds));
  } catch {
    row.skipped = 'Stream failed or ended early';
  } finally {
    // Closing the HTTP stream normally clears its frequency. Never replace a new tune.
    await wait(400);
    if ((await get('status'))?.startsWith('ch=none ')) {
      try {
        if (!await tuneIfFree(controller, ip, index, channel.frequency)) row.restoreFailed = true;
      } catch { row.restoreFailed = true; }
    }
  }
  return row;
}

async function networkTest(controller, ip, rows, lineup, seconds, load) {
  const latency = ping(ip, seconds);
  const jobs = [];
  if (load) {
    rows.forEach((signal, index) => {
      const channel = lineup.find(c => c.frequency === signal?.frequency);
      if (!signal?.locked || !channel || !/^\d+\.\d+$/.test(channel.number)) return;
      jobs.push(streamTest(controller, ip, index, channel, seconds)
        .catch(() => ({ index, number: channel.number, skipped: 'Tuner unavailable' })));
    });
  }
  const streams = await Promise.all(jobs);
  return { ping: await latency, load, streams };
}
module.exports = { networkTest, parsePing, streamTest, measureStream };
