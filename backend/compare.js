const { isIPv4 } = require('net');

function hasLock(value) {
  return Boolean(value && value !== 'none' && !value.startsWith('('));
}

async function tuneIfFree(controller, ip, index, frequency) {
  const [target, lock] = await Promise.all(['target', 'lockkey'].map(key =>
    controller.getStatusCommand(ip, index, key)));
  if (target !== 'none' || lock !== 'none') return false;
  await controller.setChannel(ip, index, 'auto:' + frequency);
  return true;
}

function rankBroadcasts(list) {
  const groups = new Map();
  for (const ch of list) {
    if (!Number.isInteger(ch.Frequency) || !ch.GuideNumber) continue;
    if (!groups.has(ch.Frequency)) groups.set(ch.Frequency, []);
    groups.get(ch.Frequency).push(ch);
  }
  return Array.from(groups, ([frequency, channels]) => {
    const major = ch => String(ch.GuideNumber).split('.')[0];
    const count = ch => channels.filter(c => major(c) === major(ch)).length;
    const first = [...channels].sort((a,b) => count(b) - count(a))[0];
    return {
      frequency, number: first.GuideNumber, name: first.GuideName,
      strength: first.SignalStrength ?? null,
      channels: channels.map(ch => ch.GuideNumber + ' ' + (ch.GuideName || ''))
    };
  }).sort((a,b) => (b.strength ?? -1) - (a.strength ?? -1));
}

function comparisonRoutes(app, controller) {
  const path = '/api/devices/:id/compare';
  const device = id => controller.devices.find(d => d.id === id && d.online && isIPv4(d.ip));
  app.get(path, async (req, res) => {
    const tuner = device(req.params.id);
    if (!tuner) return res.sendStatus(404);
    try {
      const response = await fetch(`http://${tuner.ip}/lineup.json?tuning`, {
        signal: AbortSignal.timeout(4000), redirect: 'error'
      });
      if (!response.ok) throw new Error();
      const list = await response.json();
      res.json(rankBroadcasts(list));
    } catch {
      res.sendStatus(503);
    }
  });
  app.post(path, async (req, res) => {
    const tuner = device(req.params.id);
    const { index, frequency } = req.body || {};
    if (!tuner || !Number.isInteger(index) || index < 0 || index > 31 ||
        !Number.isInteger(frequency) || frequency < 54000000 || frequency > 900000000) {
      return res.sendStatus(400);
    }
    try {
      if (!await tuneIfFree(controller, tuner.ip, index, frequency)) return res.sendStatus(409);
      res.sendStatus(204);
    } catch {
      res.sendStatus(503);
    }
  });
}

module.exports = { rankBroadcasts, hasLock, tuneIfFree, comparisonRoutes };
