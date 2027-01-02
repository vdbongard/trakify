import { Component, computed, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatSelectModule } from '@angular/material/select';
import { AppStatusService } from '@core/config/app-status.service';
import { AuthService } from '@core/auth/auth.service';
import { ConfigService } from '@core/config/config.service';
import { SyncService } from '@core/sync/sync.service';
import { RELOAD_APP } from '@core/config/reload-app.token';
import { Language, LanguageName, LanguageShort } from '@type/Config';
import { Theme } from '@type/Enum';
import { SettingRowComponent } from './ui/setting-row/setting-row.component';
import { SettingToggleRowComponent } from './ui/setting-toggle-row/setting-toggle-row.component';
import { SettingsSectionComponent } from './ui/settings-section/settings-section.component';
import { SettingsUpdateButtonComponent } from './ui/settings-update-button/settings-update-button.component';

@Component({
  selector: 't-settings',
  imports: [
    MatButtonModule,
    MatButtonToggleModule,
    MatFormFieldModule,
    MatIconModule,
    MatSelectModule,
    SettingsSectionComponent,
    SettingRowComponent,
    SettingToggleRowComponent,
    SettingsUpdateButtonComponent,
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
  readonly updateStatus = this.appStatus.updateStatus;
  readonly updateDescription = this.appStatus.isUpdateCheckEnabled
    ? 'Check if a newer version of Trakify is ready to install.'
    : 'Update checks are only available in production builds with service worker support.';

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

  onInstallUpdate(): void {
    void this.appStatus.activateUpdate();
  }

  onRefresh(): void {
    this.reloadApp();
  }
}
