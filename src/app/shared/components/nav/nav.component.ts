import { Component, input } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { Link } from '@type/Router';
import { AuthenticatedNavComponent } from './authenticated-nav/authenticated-nav.component';

@Component({
  selector: 't-nav',
  imports: [NgTemplateOutlet, AuthenticatedNavComponent],
  templateUrl: './nav.component.html',
  styleUrl: './nav.component.scss',
})
export class NavComponent {
  isLoggedIn = input<boolean>();
  isAuthRefreshing = input(false);
  isDesktop = input(true);
  activeTabLink = input<Link>();
  tabLinks = input<Link[]>([]);
}
