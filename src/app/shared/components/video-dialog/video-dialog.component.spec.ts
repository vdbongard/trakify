import { ComponentFixture, TestBed } from '@angular/core/testing';
import { VideoDialogComponent } from './video-dialog.component';
import { MAT_DIALOG_DATA } from '@angular/material/dialog';
import { VideoDialogData } from '@type/Dialog';
import { mockVideo } from '@shared/mocks/mockVideo';

describe('VideoDialogComponent', () => {
  let fixture: ComponentFixture<VideoDialogComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      providers: [
        {
          provide: MAT_DIALOG_DATA,
          useValue: {
            video: mockVideo,
          } as VideoDialogData,
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(VideoDialogComponent);
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('should render iframe with trailer title', () => {
    const iframe = fixture.nativeElement.querySelector('iframe');
    expect(iframe).toBeTruthy();
    expect(iframe.title).toBe('Trailer');
    expect(iframe.src).toContain(`https://www.youtube.com/embed/${mockVideo.key}?autoplay=1`);
  });

  it('should render iframe as a full-width black block element', () => {
    const host = fixture.nativeElement as HTMLElement;
    host.style.display = 'block';
    host.style.width = '393px';

    const iframe = host.querySelector('iframe') as HTMLIFrameElement;
    const style = getComputedStyle(iframe);

    expect(style.display).toBe('block');
    expect(style.backgroundColor).toBe('rgb(0, 0, 0)');
    expect(iframe.getBoundingClientRect().width).toBe(393);
  });

  it('should not render iframe when video key is invalid', async () => {
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      providers: [
        {
          provide: MAT_DIALOG_DATA,
          useValue: {
            video: { ...mockVideo, key: '../evil?foo=bar' },
          } as VideoDialogData,
        },
      ],
    }).compileComponents();

    const invalidFixture = TestBed.createComponent(VideoDialogComponent);
    invalidFixture.detectChanges();

    expect(invalidFixture.nativeElement.querySelector('iframe')).toBeNull();
  });
});
