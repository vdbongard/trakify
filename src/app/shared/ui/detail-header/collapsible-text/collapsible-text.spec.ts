import {
  clearCollapsibleInlineStyles,
  measureCollapsedTextHeight,
  nextCollapsibleTextId,
  toggleCollapsibleTextHeight,
} from './collapsible-text';

describe('collapsibleText helpers', () => {
  it('generates incrementing ids with the requested prefix', () => {
    const first = nextCollapsibleTextId('person-biography');
    const second = nextCollapsibleTextId('person-biography');
    expect(first).toMatch(/^person-biography-\d+$/);
    expect(second).not.toBe(first);
  });

  it('clears inline height and maxBlockSize styles', () => {
    const wrapper = document.createElement('div');
    wrapper.style.height = '120px';
    wrapper.style.maxBlockSize = 'none';

    clearCollapsibleInlineStyles(wrapper);

    expect(wrapper.style.height).toBe('');
    expect(wrapper.style.maxBlockSize).toBe('');
  });

  it('measures collapsed text height from computed line-height', () => {
    const wrapper = document.createElement('div');
    wrapper.style.lineHeight = '20px';
    document.body.appendChild(wrapper);
    try {
      expect(measureCollapsedTextHeight(wrapper).height).toBe(120);
    } finally {
      wrapper.remove();
    }
  });

  it('uses the computed --overview-collapsed-lines custom property when set', () => {
    const wrapper = document.createElement('div');
    wrapper.style.lineHeight = '20px';
    wrapper.style.setProperty('--overview-collapsed-lines', '10');
    document.body.appendChild(wrapper);
    try {
      expect(measureCollapsedTextHeight(wrapper).height).toBe(200);
    } finally {
      wrapper.remove();
    }
  });

  it('updates expanded state immediately when no height transition is configured', () => {
    const wrapper = document.createElement('div');
    const content = document.createElement('p');
    let expanded = false;

    toggleCollapsibleTextHeight(
      wrapper,
      content,
      true,
      () => 100,
      (value) => {
        expanded = value;
      },
    );

    expect(expanded).toBe(true);
  });
});
