import { toUrl } from './toUrl';

describe('toUrl', () => {
  it('should clear remaining placeholders if too few arguments are provided', () => {
    const template = 'shows/%/seasons/%';
    const result = toUrl(template, ['breaking-bad']);
    expect(result).toBe('shows/breaking-bad/seasons/');
  });
});
