import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HideRippleOnScrollDirective } from '@shared/directives/hide-ripple-on-scroll.directive';
import { MatRipple } from '@angular/material/core';
import { ConfigService } from '@services/config.service';

describe('HideRippleOnScrollDirective', () => {
  let fixture: ComponentFixture<TestRippleComponent>;

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [HideRippleOnScrollDirective, MatRipple],
    }).compileComponents();

    fixture = TestBed.createComponent(TestRippleComponent);
    fixture.detectChanges();
  });

  afterEach(() => {
    localStorage.clear();
    document.documentElement.classList.remove('no-ripple', 'allow-overscroll');
  });

  it('should create', () => {
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('should show ripple on click', () => {
    const div = fixture.nativeElement.querySelector('div');

    div.dispatchEvent(
      new PointerEvent('pointerdown', {
        clientX: 100,
        clientY: 100,
        button: 0,
        pointerType: 'mouse',
      }),
    );

    const ripple = fixture.nativeElement.querySelector('.mat-ripple-element');
    expect(ripple).toBeTruthy();
  });

  it('does not show ripple when rippleEffect is disabled', () => {
    const configService = TestBed.inject(ConfigService);
    configService.setRippleEffect(false);

    const div = fixture.nativeElement.querySelector('div');
    div.dispatchEvent(
      new PointerEvent('pointerdown', {
        clientX: 100,
        clientY: 100,
        button: 0,
        pointerType: 'mouse',
      }),
    );

    const ripple = fixture.nativeElement.querySelector('.mat-ripple-element');
    expect(ripple).toBeNull();
  });
});

@Component({
  template: `<div tHideRippleOnScroll matRipple>Hide Ripple On Scroll</div>`,
  imports: [HideRippleOnScrollDirective, MatRipple],
})
class TestRippleComponent {}
