import { translatedOrUndefined } from './translation';

describe('translation helpers', () => {
  describe('translatedOrUndefined', () => {
    it('should return undefined if translationObject is missing or empty', () => {
      expect(translatedOrUndefined(undefined)).toBeUndefined();
      expect(translatedOrUndefined({})).toBeUndefined();
    });

    it('should return translated object if translationObject is present', () => {
      const show = { title: 'Old Title', overview: 'Old Overview' };
      const translation = { title: 'New Title', overview: 'New Overview' };
      const result = translatedOrUndefined(show, translation);

      expect(result?.title).toBe('New Title');
      expect(result?.overview).toBe('New Overview');
    });
  });
});
