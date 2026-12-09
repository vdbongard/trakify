import type { ArtworkName } from '@type/Artwork';
import { createArtworkLightbox } from './artworkLightbox';

const STILL: ArtworkName = 'still';

const TRANSPARENT_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

function addArtworkLink(gallery: HTMLElement): HTMLAnchorElement {
  const link = document.createElement('a');
  link.className = 'image-link';
  link.href = TRANSPARENT_PNG;
  link.target = '_blank';
  link.dataset['pswpWidth'] = '1';
  link.dataset['pswpHeight'] = '1';
  gallery.appendChild(link);
  return link;
}

function click(link: HTMLAnchorElement): MouseEvent {
  const event = new MouseEvent('click', { bubbles: true, cancelable: true });
  link.dispatchEvent(event);
  return event;
}

describe('createArtworkLightbox', () => {
  let gallery: HTMLElement;
  let lightbox: ReturnType<typeof createArtworkLightbox> | undefined;

  beforeEach(() => {
    gallery = document.createElement('div');
    document.body.appendChild(gallery);
  });

  afterEach(async () => {
    if (typeof history.state?.pswp === 'number') {
      const popped = new Promise<void>((resolve) => {
        window.addEventListener('popstate', () => resolve(), { once: true });
      });
      history.back();
      await popped;
    }
    lightbox?.destroy();
    window.pswp?.destroy();
    if (window.pswp) await vi.waitFor(() => expect(window.pswp).toBeFalsy(), { timeout: 5000 });
    document.querySelector('.pswp')?.remove();
    delete (window as { pswp?: unknown }).pswp;
    if (location.hash) {
      history.replaceState(history.state, '', `${location.pathname}${location.search}`);
    }
    gallery.remove();
  });

  async function openViewer(): Promise<HTMLAnchorElement> {
    const link = addArtworkLink(gallery);
    click(link);
    await waitForOpenViewer();
    return link;
  }

  async function waitForOpenViewer(): Promise<void> {
    await vi.waitFor(() => expect(window.pswp).toBeTruthy());
    await vi.waitFor(() => expect(window.pswp?.opener.isOpen).toBe(true));
  }

  it('closes the viewer when back arrives while it is still opening', async () => {
    lightbox = createArtworkLightbox(gallery, STILL);
    const link = addArtworkLink(gallery);
    click(link);
    await vi.waitFor(() => expect(window.pswp).toBeTruthy());

    history.back();

    await vi.waitFor(() => expect(window.pswp?.opener.isClosing).toBe(true));
  });

  it('gives the entry back when the viewer is closed another way', async () => {
    lightbox = createArtworkLightbox(gallery, STILL);
    await openViewer();

    window.pswp.close();

    await vi.waitFor(() => expect(history.state?.pswp).toBeUndefined());
    expect(location.hash).toBe('');
  });

  it('stops naming the viewer when one opened from a shared link is closed', async () => {
    history.replaceState(null, '', '#artwork=still');
    addArtworkLink(gallery);
    lightbox = createArtworkLightbox(gallery, STILL);
    await waitForOpenViewer();

    window.pswp.close();

    await vi.waitFor(() => expect(location.hash).toBe(''));
  });

  it('opens the viewer again when the browser goes forward onto a named entry', async () => {
    lightbox = createArtworkLightbox(gallery, STILL);
    await openViewer();
    history.back();
    await vi.waitFor(() => expect(window.pswp).toBeFalsy());

    history.forward();

    await waitForOpenViewer();
    expect(location.hash).toBe('#artwork=still');

    history.back();
    await vi.waitFor(() => expect(window.pswp).toBeFalsy());
    expect(location.hash).toBe('');
  });
});
