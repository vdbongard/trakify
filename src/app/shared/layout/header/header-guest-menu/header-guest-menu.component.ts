import { afterNextRender, Component, input, output, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule, MatMenuTrigger } from '@angular/material/menu';

@Component({
  selector: 't-header-guest-menu',
  imports: [MatButtonModule, MatIconModule, MatMenuModule, RouterLink],
  templateUrl: './header-guest-menu.component.html',
  styleUrl: './header-guest-menu.component.scss',
})
export class HeaderGuestMenuComponent {
  autoOpen = input(false);
  autoOpened = output<void>();
  share = output<void>();
  private readonly menuTrigger = viewChild.required(MatMenuTrigger);

  constructor() {
    afterNextRender(() => {
      if (this.autoOpen()) {
        this.menuTrigger().openMenu();
        this.autoOpened.emit();
      }
    });
  }
}
