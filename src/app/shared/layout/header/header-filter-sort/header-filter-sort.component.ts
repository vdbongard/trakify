import { Component, computed, inject, input } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatRadioModule } from '@angular/material/radio';
import { ConfigService } from '@core/config/config.service';
import type { Config, Filter } from '@type/Config';

@Component({
  selector: 't-header-filter-sort',
  imports: [
    FormsModule,
    MatButtonModule,
    MatCheckboxModule,
    MatIconModule,
    MatMenuModule,
    MatRadioModule,
  ],
  templateUrl: './header-filter-sort.component.html',
  styleUrl: './header-filter-sort.component.scss',
})
export class HeaderFilterSortComponent {
  hasFilter = input<boolean>(false);
  hasSort = input<boolean>(false);
  url = input.required<string>();
  config = input<Config>();

  private readonly configService = inject(ConfigService);

  activeFilters = computed(() => {
    const config = this.config();
    if (!config) return [];
    if (this.url() === '/shows/progress') return config.filters;
    if (this.url() === '/shows/upcoming') return config.upcomingFilters;
    return [];
  });

  hideFilters = computed(() => this.activeFilters().filter((v) => v.category === 'hide'));
  showFilters = computed(() => this.activeFilters().filter((v) => v.category === 'show'));

  onFilterChange(filter: Filter): void {
    if (!this.config()) return;
    const filters = [...this.config()!.filters, ...this.config()!.upcomingFilters];
    const otherCategory = filter.category === 'hide' ? 'show' : 'hide';
    const otherFilter = filters.find(
      (innerFilter) =>
        innerFilter.name === filter.name &&
        innerFilter.value &&
        innerFilter.category === otherCategory,
    );
    if (otherFilter) otherFilter.value = false;
    this.configService.config.sync();
  }
}
