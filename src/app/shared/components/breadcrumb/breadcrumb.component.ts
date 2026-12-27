import { Component, inject, input } from '@angular/core';
import type { BreadcrumbPart } from '@type/Breadcrumb';
import { Router, RouterModule } from '@angular/router';
import { TickerComponent } from '@shared/components/ticker/ticker.component';

@Component({
  selector: 't-breadcrumb',
  imports: [RouterModule, TickerComponent],
  templateUrl: './breadcrumb.component.html',
  styleUrl: './breadcrumb.component.scss',
})
export class BreadcrumbComponent {
  parts = input<BreadcrumbPart[]>([]);

  private readonly router = inject(Router);

  get back(): string {
    return this.router.url;
  }
}
