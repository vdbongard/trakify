import { ComponentFixture, TestBed } from '@angular/core/testing';
import { SeenParticlesComponent } from './seen-particles.component';

describe('SeenParticlesComponent', () => {
  let fixture: ComponentFixture<SeenParticlesComponent>;

  beforeEach(async () => {
    vi.useFakeTimers();
    await TestBed.configureTestingModule({
      imports: [SeenParticlesComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(SeenParticlesComponent);
    fixture.detectChanges();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('renders 8 particles and emits finished after 800ms', () => {
    const finished = vi.fn();
    fixture.componentInstance.finished.subscribe(finished);

    expect(fixture.nativeElement.querySelectorAll('.particle')).toHaveLength(8);

    vi.advanceTimersByTime(799);
    expect(finished).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(finished).toHaveBeenCalledOnce();
  });

  it('does not emit finished if destroyed before the burst completes', () => {
    const finished = vi.fn();
    fixture.componentInstance.finished.subscribe(finished);

    fixture.destroy();
    vi.advanceTimersByTime(800);

    expect(finished).not.toHaveBeenCalled();
  });
});
