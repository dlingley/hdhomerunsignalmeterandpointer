import { sensorAngle, turn, snapshot } from './heading';

test('accepts north referenced events and takes the shortest turn across north', () => {
  expect(sensorAngle({ alpha: 45, absolute: false })).toBeNull();
  expect(sensorAngle({ alpha: null, absolute: true })).toBeNull();
  expect(sensorAngle({ alpha: 270, absolute: true })).toBe(90);
  expect(turn(357, 3)).toBe(6);
  expect(turn(2, 358)).toBe(-4);
});
test('keeps uncorrected magnetic angles separate and handles north', () => {
  expect(snapshot(0, 'manual-true', -5, 0, 183000000).trueHeading).toBe(0);
  expect(snapshot(2, 'sensor', -5, 0).trueHeading).toBe(357);
  expect(snapshot(2, 'sensor', null, 0).trueHeading).toBeNull();
  expect(snapshot(null, 'sensor', 0, 0)).toBeNull();
});
