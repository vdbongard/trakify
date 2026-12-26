import { Component, inject, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { MatSnackBar } from '@angular/material/snack-bar';
import { OAuthService } from 'angular-oauth2-oidc';
import { AuthService } from '@services/auth.service';
import { SpinnerComponent } from '@shared/components/spinner/spinner.component';
import { onError } from '@helper/error';

@Component({
  selector: 't-redirect',
  imports: [SpinnerComponent],
  templateUrl: './redirect.component.html',
  styleUrl: './redirect.component.scss',
})
export default class RedirectComponent implements OnInit {
  private readonly oauthService = inject(OAuthService);
  private readonly router = inject(Router);
  private readonly authService = inject(AuthService);
  private readonly snackBar = inject(MatSnackBar);

  async ngOnInit(): Promise<void> {
    try {
      await this.oauthService.tryLoginCodeFlow();

      if (this.oauthService.hasValidAccessToken()) {
        this.authService.isLoggedIn.set(true);
        await this.router.navigate(['']);
      } else {
        onError(Error('Something went wrong'), this.snackBar);
      }
    } catch {
      onError(Error('Something went wrong'), this.snackBar);
    }
  }
}
