export function band(mhz) {
  if (mhz >= 174 && mhz <= 216) return 'High VHF';
  if (mhz >= 54 && mhz <= 88) return 'Low VHF';
  if (mhz >= 470 && mhz <= 806) return 'UHF';
  return '';
}

export function barAxis(bearing) {
  const end = Math.round(bearing + 90) % 180;
  return `${end}°–${end + 180}° true`;
}

export function element(mhz, mount) {
  const range = band(mhz);
  if (!range || mount === 'generic') return range;
  if (range === 'Low VHF') return 'Low VHF · outside 2V rating';
  return range + (range === 'UHF' ? ' · Front loops' : ' · Long bar');
}

export function aim(mhz, bearing, mount) {
  const range = band(mhz);
  if (!range || mount === 'generic') return '';
  const direction = Number.isFinite(bearing) ? `${Math.round(bearing) % 360}° true` : 'the tower';
  if (range === 'Low VHF') return 'The ClearStream 2V is rated for high VHF and UHF. Low VHF reception may be limited.';
  if (range === 'UHF') return `Face the loops toward ${direction}, with the metal grid behind them. Check the VHF channel after each turn.`;
  const axis = Number.isFinite(bearing) ? ` Run the bar along ${barAxis(bearing)}.` : '';
  const move = mount === 'separate'
    ? 'Leave the loops in place and adjust only the independently mounted bar.'
    : 'The stock clip fixes the bar to the grid. Turn the whole assembly and monitor the UHF channels.';
  return `Keep the bar horizontal, broadside to ${direction}. Neither tip should point at the tower.${axis} ${move}`;
}
