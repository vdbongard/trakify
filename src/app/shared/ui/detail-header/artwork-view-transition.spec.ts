import { supportsViewTransitionClass } from './artwork-view-transition';

describe('supportsViewTransitionClass', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('delegates to CSS.supports for view-transition-class', () => {
    const supportsSpy = vi.spyOn(CSS, 'supports').mockReturnValue(true);

    expect(supportsViewTransitionClass()).toBe(true);
    expect(supportsSpy).toHaveBeenCalledWith('view-transition-class', 'detail-artwork');

    supportsSpy.mockReturnValue(false);
    expect(supportsViewTransitionClass()).toBe(false);
  });
});
