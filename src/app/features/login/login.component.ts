import { Component, effect, inject } from '@angular/core';
import { Router } from '@angular/router';
import { OAuthService } from 'angular-oauth2-oidc';
import { AuthService } from '@core/auth/auth.service';
import { MatButtonModule } from '@angular/material/button';

@Component({
  selector: 't-login',
  imports: [MatButtonModule],
  templateUrl: './login.component.html',
  styleUrl: './login.component.scss',
})
export default class LoginComponent {
  private readonly router = inject(Router);
  private readonly authService = inject(AuthService);
  private readonly oauthService = inject(OAuthService);

  readonly navigateRoot = effect(() => {
    if (this.authService.isLoggedIn()) {
      this.router.navigate(['']);
    }
  });

  login(): void {
    this.oauthService.initCodeFlow();
  }
}
