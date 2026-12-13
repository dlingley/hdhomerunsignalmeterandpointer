import { aim, band, barAxis, element } from './antennaGuide';

test('guidance follows physical frequency and mounting hardware', () => {
  expect(band(183)).toBe('High VHF');
  expect(barAxis(120)).toBe('30°–210° true');
  expect(barAxis(300)).toBe(barAxis(120));
  expect(aim(183, 120, 'fixed')).toContain('whole assembly');
  expect(aim(183, 120, 'separate')).toContain('only the independently mounted bar');
  for (const mhz of [503, 563, 611]) expect(element(mhz, 'fixed')).toContain('Front loops');
  expect(aim(183, undefined, 'fixed')).not.toContain('°');
  expect(aim(183, 120, 'generic')).toBe('');
  expect(band(57)).toBe('Low VHF');
  expect(band(0)).toBe('');
});
