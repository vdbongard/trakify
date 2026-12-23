import { Component, computed, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatSelectModule } from '@angular/material/select';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { AppStatusService } from '@services/app-status.service';
import { AuthService } from '@services/auth.service';
import { ConfigService } from '@services/config.service';
import { SyncService } from '@services/sync.service';
import { Language, LanguageName, LanguageShort } from '@type/Config';
import { Theme } from '@type/Enum';
import { RELOAD_APP } from './reload-app.token';

@Component({
  selector: 't-settings',
  imports: [
    MatButtonModule,
    MatButtonToggleModule,
    MatFormFieldModule,
    MatIconModule,
    MatSelectModule,
    MatSlideToggleModule,
  ],
  templateUrl: './settings.component.html',
  styleUrl: './settings.component.scss',
})
export default class SettingsComponent {
  private readonly configService = inject(ConfigService);
  private readonly syncService = inject(SyncService);
  private readonly authService = inject(AuthService);
  private readonly appStatus = inject(AppStatusService);
  private readonly reloadApp = inject(RELOAD_APP);

  readonly theme = computed(() => this.configService.config.signal().theme);
  readonly language = computed(() => this.configService.config.signal().language);
  readonly viewTransitions = computed(() => this.configService.config.signal().viewTransitions);
  readonly rippleEffect = computed(() => this.configService.config.signal().rippleEffect);
  readonly preventOverscroll = computed(() => this.configService.config.signal().preventOverscroll);
  readonly isLoggedIn = this.authService.isLoggedIn;
  readonly isSyncing = this.syncService.isSyncing;
  readonly isUpdateCheckEnabled = this.appStatus.isUpdateCheckEnabled;
  readonly isCheckingForUpdate = this.appStatus.isCheckingForUpdate;

  protected readonly Theme = Theme;
  protected readonly Languages: readonly Language[] = [
    { name: LanguageName.EN_US, short: LanguageShort.EN_US },
    { name: LanguageName.DE_DE, short: LanguageShort.DE_DE },
  ];

  onThemeChange(theme: Theme): void {
    this.configService.setTheme(theme);
  }

  onLanguageChange(language: LanguageShort): void {
    if (language === this.language()) return;
    this.configService.setLanguage(language);
    this.syncService.sync(undefined, { deferPublish: true });
  }

  onViewTransitionsChange(enabled: boolean): void {
    this.configService.setViewTransitions(enabled);
  }

  onRippleEffectChange(enabled: boolean): void {
    this.configService.setRippleEffect(enabled);
  }

  onPreventOverscrollChange(enabled: boolean): void {
    this.configService.setPreventOverscroll(enabled);
  }

  onSyncNew(): void {
    this.syncService.syncNew({ showSyncingSnackbar: true });
  }

  onSyncAll(): void {
    this.syncService.syncAll({ showSyncingSnackbar: true });
  }

  onCheckForUpdate(): void {
    void this.appStatus.checkForUpdate();
  }

  onRefresh(): void {
    this.reloadApp();
  }
}
