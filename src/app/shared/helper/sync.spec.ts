import { isSyncStale } from './sync';

describe('isSyncStale', () => {
  const now = new Date('2024-05-01T12:00:00.000Z');

  it('returns false when the last sync is within the last hour', () => {
    expect(isSyncStale('2024-05-01T11:00:01.000Z', now)).toBe(false);
  });
});
