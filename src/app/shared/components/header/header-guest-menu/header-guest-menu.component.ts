import { afterNextRender, Component, input, output, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule, MatMenuTrigger } from '@angular/material/menu';

@Component({
  selector: 't-header-guest-menu',
  imports: [MatButtonModule, MatIconModule, MatMenuModule, RouterLink],
  template: `
    <button matIconButton aria-label="Open menu" [matMenuTriggerFor]="guestMenu">
      <mat-icon svgIcon="more_vert" />
    </button>

    <mat-menu #guestMenu="matMenu">
      <ng-template matMenuContent>
        <a mat-menu-item routerLink="/login">
          <mat-icon svgIcon="login" />
          <span>Login</span>
        </a>
        <button mat-menu-item (click)="share.emit()">
          <mat-icon svgIcon="share" />
          <span>Share</span>
        </button>
        <a mat-menu-item routerLink="/about">
          <mat-icon svgIcon="info" />
          <span>About</span>
        </a>
        <a mat-menu-item routerLink="/settings">
          <mat-icon svgIcon="settings" />
          <span>Settings</span>
        </a>
      </ng-template>
    </mat-menu>
  `,
  styles: ':host { display: contents; }',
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
