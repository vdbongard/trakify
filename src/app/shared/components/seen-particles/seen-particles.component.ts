import { Component, input } from '@angular/core';

@Component({
  selector: 't-seen-particles',
  templateUrl: './seen-particles.component.html',
  styleUrl: './seen-particles.component.scss',
})
export class SeenParticlesComponent {
  fixedOrigin = input<{ x: number; y: number }>();
}
