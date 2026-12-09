import { getTraktSlug } from './getTraktSlug';

describe('getTraktSlug', () => {
  it('should strip accents', () => {
    expect(getTraktSlug('Krzysztof Kieślowski')).toBe('krzysztof-kieslowski');
    expect(getTraktSlug('Tchéky Karyo')).toBe('tcheky-karyo');
  });

  it('should trim leading and trailing hyphens', () => {
    expect(getTraktSlug('  Actor One  ')).toBe('actor-one');
    expect(getTraktSlug('.')).toBe('');
  });
});
