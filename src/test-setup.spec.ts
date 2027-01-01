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

      image.dispatchEvent(new Event('load'));
      image.dispatchEvent(new Event('error'));
      expect(events).toEqual(['load', 'error']);
    } finally {
      image.remove();
    }
  });

  it('blocks external API requests instead of hitting the live network', async () => {
    await expect(fetch('https://api.themoviedb.org/3/tv/1', { mode: 'no-cors' })).rejects.toThrow();
  });
});
