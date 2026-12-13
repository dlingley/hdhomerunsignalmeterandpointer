// Match an entire transport stream only when its identity is unambiguous.
function matchLineup(stations, lineup) {
  const groups = new Map();
  for (const ch of lineup) {
    if (!/^\d+\.\d+$/.test(ch.GuideNumber) || !ch.Frequency) continue;
    const key = ch.Frequency + ':' + (ch.TransportStreamID || ch.GuideNumber.split('.')[0]);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(ch);
  }
  for (const group of groups.values()) {
    const sameRF = stations.filter(s => s.frequencyMHz * 1e6 === group[0].Frequency);
    const named = sameRF.filter(s => group.some(ch =>
      String(ch.GuideName || '').toUpperCase().split('-')[0] === s.call.split('-')[0]));
    const matches = named.length ? named : sameRF.filter(s => s.virtual &&
      group.some(ch => ch.GuideNumber.startsWith(s.virtual + '.')));
    if (matches.length !== 1) continue;
    const station = matches[0];
    for (const ch of group) {
      const key = ch.savedOnly ? 'savedChannels' : 'channels';
      (station[key] ||= []).push({ number: ch.GuideNumber, name: ch.GuideName });
      if (!ch.savedOnly && Number.isFinite(ch.SignalStrength) && Number.isFinite(ch.SignalQuality)) {
        station.scan = { strength: ch.SignalStrength, quality: ch.SignalQuality };
      }
    }
  }

  // Only suggest saved broadcasts near a known aim and within a comparable range.
  const current = stations.filter(s => s.channels?.length);
  for (const s of stations) {
    if (s.channels || !s.savedChannels || current.some(c => c.rf === s.rf)) continue;
    const paths = current.map(c => ({
      call: c.call, distance: c.distanceKm,
      offset: Math.abs((s.bearing - c.bearing + 540) % 360 - 180)
    })).filter(p => p.offset <= 25 && s.distanceKm <= p.distance * 1.6)
      .sort((a, b) => a.offset - b.offset || b.distance - a.distance);
    if (paths.length) s.reference = paths[0];
  }
}
module.exports = { matchLineup };
