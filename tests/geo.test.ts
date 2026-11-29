import { describe, expect, it } from 'vitest';
import { pointInGeometry, validCoords, type Geometry } from '../src/services/geo/boundary';
import maharashtra from '../src/data/maharashtra.json';

const mh = maharashtra as unknown as Geometry;

describe('Maharashtra boundary', () => {
  it.each([
    ['Pune', 18.5204, 73.8567],
    ['Mumbai (Fort)', 18.9322, 72.8351],
    ['Nagpur', 21.1458, 79.0882],
    ['Shirdi', 19.7645, 74.4762],
    ['Gadchiroli', 20.1809, 80.0035],
    ['Sawantwadi', 15.9047, 73.8213],
  ])('accepts %s', (_n, lat, lng) => expect(pointInGeometry(lat, lng, mh)).toBe(true));

  it.each([
    ['Panaji, Goa', 15.4909, 73.8278],
    ['Belagavi, Karnataka', 15.8497, 74.4977],
    ['Hyderabad, Telangana', 17.385, 78.4867],
    ['Indore, Madhya Pradesh', 22.7196, 75.8577],
    ['Surat, Gujarat', 21.1702, 72.8311],
    ['Arabian Sea off Mumbai', 18.9, 72.2],
  ])('rejects %s', (_n, lat, lng) => expect(pointInGeometry(lat, lng, mh)).toBe(false));

  it('rejects invalid coordinates', () => {
    expect(validCoords(NaN, 73)).toBe(false);
    expect(validCoords(91, 73)).toBe(false);
    expect(validCoords('18', 73)).toBe(false);
    expect(validCoords(18.5, 73.8)).toBe(true);
  });
});
