import { mod } from './mod';

describe('mod', () => {
  it('should return 0 if either argument is undefined', () => {
    expect(mod(undefined, 5)).toBe(0);
    expect(mod(5, undefined)).toBe(0);
    expect(mod(undefined, undefined)).toBe(0);
  });
});
