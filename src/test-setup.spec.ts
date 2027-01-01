describe('test-setup external network isolation', () => {
  it('keeps external TMDB image requests pending without firing unsolicited load or error events', async () => {
    const events: string[] = [];
    const image = document.createElement('img');
    image.addEventListener('load', () => events.push('load'));
    image.addEventListener('error', () => events.push('error'));
    image.src = 'https://image.tmdb.org/t/p/w300/still.jpg';
    document.body.appendChild(image);

    try {
      await new Promise((resolve) => setTimeout(resolve, 250));
      expect(events).toEqual([]);
      expect(performance.getEntriesByName(image.src)).toHaveLength(0);
    } finally {
      image.remove();
    }
  });

  it('fulfills external document iframes with an empty page instead of hitting the live network', async () => {
    const iframe = document.createElement('iframe');
    const loaded = new Promise<void>((resolve, reject) => {
      iframe.addEventListener('load', () => resolve(), { once: true });
      iframe.addEventListener('error', () => reject(new Error('iframe failed to load')), {
        once: true,
      });
    });
    iframe.src = 'https://www.youtube.com/embed/test-video';
    document.body.appendChild(iframe);

    try {
      await loaded;
    } finally {
      iframe.remove();
    }
  });

  it('aborts other external requests instead of hitting the live network', async () => {
    await expect(fetch('https://api.themoviedb.org/3/tv/1', { mode: 'no-cors' })).rejects.toThrow();
  });

  it('leaves local static assets unblocked', async () => {
    const response = await fetch('/still.png');
    expect(response.ok).toBe(true);
  });
});
