import { ComponentFixture, TestBed } from '@angular/core/testing';
import { PosterCacheService } from '@core/media/poster-cache.service';
import { ArtworkImageComponent } from './artwork-image.component';

describe('ArtworkImageComponent', () => {
  let fixture: ComponentFixture<ArtworkImageComponent>;
  let nativeElement: HTMLElement;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ArtworkImageComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(ArtworkImageComponent);
    fixture.componentRef.setInput('size', { width: 185, height: 278 });
    nativeElement = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
  });

  it('renders a calm loading placeholder without fallback artwork when src is undefined and not missing', () => {
    expect(nativeElement.querySelector('div.artwork-placeholder')).toBeTruthy();
    expect(nativeElement.querySelector('img')).toBeNull();
  });

  it('renders the round Trakify logo poster fallback when isMissing is true', () => {
    fixture.componentRef.setInput('fallback', { isMissing: true });
    fixture.componentRef.setInput('alt', 'Show Poster');
    fixture.detectChanges();

    const fallback = nativeElement.querySelector<HTMLImageElement>('img.artwork-image');
    expect(fallback).toBeTruthy();
    expect(fallback?.getAttribute('src')).toBe('/poster.png');
    expect(fallback?.alt).toBe('Show Poster');
  });

  it('renders the round Trakify logo still fallback when variant is still and isMissing is true', () => {
    fixture.componentRef.setInput('fallback', {
      variant: 'still',
      isMissing: true,
      alt: 'Open episode',
    });
    fixture.detectChanges();

    const fallback = nativeElement.querySelector<HTMLImageElement>('img.artwork-image');
    expect(fallback).toBeTruthy();
    expect(fallback?.getAttribute('src')).toBe('/still.png');
    expect(fallback?.alt).toBe('Open episode');
  });

  it('keeps the image hidden until load fires, then reveals it and caches its URL', () => {
    fixture.componentRef.setInput('src', 'https://image.tmdb.org/t/p/w185/poster.jpg');
    fixture.componentRef.setInput('alt', 'Breaking Bad Poster');
    fixture.detectChanges();

    const image = nativeElement.querySelector<HTMLImageElement>('img.artwork-image');
    expect(image).toBeTruthy();
    expect(image?.classList.contains('not-loaded')).toBe(true);

    image?.dispatchEvent(new Event('load'));
    fixture.detectChanges();

    expect(image?.classList.contains('not-loaded')).toBe(false);
    expect(
      TestBed.inject(PosterCacheService).isUrlPainted('https://image.tmdb.org/t/p/w185/poster.jpg'),
    ).toBe(true);
  });

  it('shows an already painted image immediately with decoding="sync"', () => {
    TestBed.inject(PosterCacheService).recordUrl('https://image.tmdb.org/t/p/w185/cached.jpg');
    fixture.componentRef.setInput('src', 'https://image.tmdb.org/t/p/w185/cached.jpg');
    fixture.detectChanges();

    const image = nativeElement.querySelector<HTMLImageElement>('img.artwork-image');
    expect(image?.classList.contains('not-loaded')).toBe(false);
    expect(image?.getAttribute('decoding')).toBe('sync');
  });

  it('falls back to the Trakify logo on image error and recovers when src changes', () => {
    const errorSpy = vi.fn();
    fixture.componentInstance.imageError.subscribe(errorSpy);
    fixture.componentRef.setInput('src', 'https://image.tmdb.org/t/p/w185/broken.jpg');
    fixture.componentRef.setInput('fallback', { variant: 'still' });
    fixture.detectChanges();

    const image = nativeElement.querySelector<HTMLImageElement>('img.artwork-image');
    image?.dispatchEvent(new Event('error'));
    fixture.detectChanges();

    expect(errorSpy).toHaveBeenCalledTimes(1);
    const fallback = nativeElement.querySelector<HTMLImageElement>('img.artwork-image');
    expect(fallback?.getAttribute('src')).toBe('/still.png');

    fixture.componentRef.setInput('src', 'https://image.tmdb.org/t/p/w185/recovered.jpg');
    fixture.detectChanges();

    const recovered = nativeElement.querySelector<HTMLImageElement>('img.artwork-image');
    expect(recovered?.getAttribute('src')).toBe('https://image.tmdb.org/t/p/w185/recovered.jpg');
  });

  it('generates responsive TMDB srcset and auto sizes for lazy images', () => {
    fixture.componentRef.setInput('src', 'https://image.tmdb.org/t/p/w185/poster.jpg');
    fixture.componentRef.setInput('responsive', {
      srcsetWidths: [92, 154, 185],
      sizes: '(min-width: 576px) 144px, 80px',
    });
    fixture.detectChanges();

    const image = nativeElement.querySelector<HTMLImageElement>('img.artwork-image');
    expect(image?.srcset).toBe(
      [
        'https://image.tmdb.org/t/p/w92/poster.jpg 92w',
        'https://image.tmdb.org/t/p/w154/poster.jpg 154w',
        'https://image.tmdb.org/t/p/w185/poster.jpg 185w',
      ].join(', '),
    );
    expect(image?.sizes).toBe('auto, (min-width: 576px) 144px, 80px');
    expect(image?.getAttribute('loading')).toBe('lazy');
    expect(image?.getAttribute('fetchpriority')).toBeNull();

    fixture.componentRef.setInput('loading', { priority: true });
    fixture.detectChanges();

    expect(image?.sizes).toBe('(min-width: 576px) 144px, 80px');
    expect(image?.getAttribute('loading')).toBe('eager');
    expect(image?.getAttribute('fetchpriority')).toBe('high');

    fixture.componentRef.setInput('loading', { fetchPriority: 'low' });
    fixture.detectChanges();

    expect(image?.getAttribute('loading')).toBe('lazy');
    expect(image?.getAttribute('fetchpriority')).toBe('low');
  });

  it('renders a stand-in image underneath without hiding the main image', () => {
    fixture.componentRef.setInput('src', 'https://image.tmdb.org/t/p/w780/still.jpg');
    fixture.componentRef.setInput('loading', {
      standIn: { src: 'https://image.tmdb.org/t/p/w300/still.jpg' },
    });
    fixture.detectChanges();

    const standIn = nativeElement.querySelector<HTMLImageElement>('img.artwork-stand-in');
    const main = nativeElement.querySelector<HTMLImageElement>('img.artwork-image');
    expect(standIn?.src).toBe('https://image.tmdb.org/t/p/w300/still.jpg');
    expect(standIn?.getAttribute('decoding')).toBe('sync');
    expect(main?.classList.contains('not-loaded')).toBe(false);
  });
});
