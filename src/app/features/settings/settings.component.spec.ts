import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { SwUpdate } from '@angular/service-worker';
import { Subject } from 'rxjs';
import { page } from 'vitest/browser';
import { provideAppIcons } from '@core/media/app-icons';
import { AuthService } from '@core/auth/auth.service';
import { ConfigService } from '@core/config/config.service';
import { SyncService } from '@core/sync/sync.service';
import { LanguageShort } from '@type/Config';
import { LocalStorage, Theme } from '@type/Enum';
import SettingsComponent from './settings.component';
import { RELOAD_APP } from '@core/config/reload-app.token';

describe('SettingsComponent', () => {
  let mockSwUpdate: {
    isEnabled: boolean;
    versionUpdates: Subject<{ type: string }>;
    unrecoverable: Subject<unknown>;
    checkForUpdate: ReturnType<typeof vi.fn>;
    activateUpdate: ReturnType<typeof vi.fn>;
  };
  let reloadSpy: ReturnType<typeof vi.fn>;
  let isLoggedInSignal: ReturnType<typeof signal<boolean>>;
  let isSyncingSignal: ReturnType<typeof signal<boolean>>;
  let syncSpy: ReturnType<typeof vi.fn>;
  let syncNewSpy: ReturnType<typeof vi.fn>;
  let syncAllSpy: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    localStorage.clear();
    document.documentElement.classList.remove(
      Theme.LIGHT,
      Theme.DARK,
      'no-ripple',
      'allow-overscroll',
    );
    vi.restoreAllMocks();
  });

  async function setup(options?: {
    isLoggedIn?: boolean;
    serviceWorkerEnabled?: boolean;
  }): Promise<ComponentFixture<SettingsComponent>> {
    isLoggedInSignal = signal(options?.isLoggedIn ?? false);
    isSyncingSignal = signal(false);
    syncSpy = vi.fn();
    syncNewSpy = vi.fn();
    syncAllSpy = vi.fn();
    reloadSpy = vi.fn();
    mockSwUpdate = {
      isEnabled: options?.serviceWorkerEnabled ?? true,
      versionUpdates: new Subject(),
      unrecoverable: new Subject(),
      checkForUpdate: vi.fn().mockResolvedValue(false),
      activateUpdate: vi.fn().mockResolvedValue(undefined),
    };

    await TestBed.configureTestingModule({
      imports: [SettingsComponent],
      providers: [
        provideAppIcons(),
        { provide: SwUpdate, useValue: mockSwUpdate },
        { provide: RELOAD_APP, useValue: reloadSpy },
        {
          provide: AuthService,
          useValue: { isLoggedIn: isLoggedInSignal.asReadonly() },
        },
        {
          provide: SyncService,
          useValue: {
            isSyncing: isSyncingSignal,
            sync: syncSpy,
            syncNew: syncNewSpy,
            syncAll: syncAllSpy,
          },
        },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(SettingsComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    return fixture;
  }

  it('hides the Sync section when logged out and shows it when logged in', async () => {
    await setup({ isLoggedIn: false });
    await expect.element(page.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible();
    await expect.element(page.getByRole('heading', { name: 'Preferences' })).toBeVisible();
    await expect.element(page.getByRole('heading', { name: 'App' })).toBeVisible();
    await expect.element(page.getByRole('heading', { name: 'Sync' })).not.toBeInTheDocument();

    TestBed.resetTestingModule();
    await setup({ isLoggedIn: true });
    await expect.element(page.getByRole('heading', { name: 'Sync' })).toBeVisible();
    await expect.element(page.getByRole('button', { name: 'Sync new' })).toBeVisible();
    await expect.element(page.getByRole('button', { name: 'Sync all' })).toBeVisible();
  });

  it('updates and persists the selected theme immediately', async () => {
    const fixture = await setup();
    const configService = TestBed.inject(ConfigService);

    await page.getByRole('radio', { name: 'Dark' }).click();
    fixture.detectChanges();

    expect(configService.config.signal().theme).toBe(Theme.DARK);
    expect(document.documentElement.classList.contains(Theme.DARK)).toBe(true);
    expect(JSON.parse(localStorage.getItem(LocalStorage.CONFIG) ?? '{}').theme).toBe(Theme.DARK);

    await page.getByRole('radio', { name: 'Light' }).click();
    fixture.detectChanges();

    expect(configService.config.signal().theme).toBe(Theme.LIGHT);
    expect(JSON.parse(localStorage.getItem(LocalStorage.CONFIG) ?? '{}').theme).toBe(Theme.LIGHT);
  });

  it('updates and persists language and triggers a deferred sync only on actual change', async () => {
    const fixture = await setup({ isLoggedIn: true });
    const configService = TestBed.inject(ConfigService);

    await page.getByRole('combobox', { name: 'Language' }).click();
    await page.getByRole('option', { name: 'Deutsch' }).click();
    fixture.detectChanges();

    expect(configService.config.signal().language).toBe(LanguageShort.DE_DE);
    expect(JSON.parse(localStorage.getItem(LocalStorage.CONFIG) ?? '{}').language).toBe(
      LanguageShort.DE_DE,
    );
    expect(syncSpy).toHaveBeenCalledTimes(1);
    expect(syncSpy).toHaveBeenCalledWith(undefined, { deferPublish: true });

    // Re-selecting the active language should not trigger another sync.
    fixture.componentInstance.onLanguageChange(LanguageShort.DE_DE);
    expect(syncSpy).toHaveBeenCalledTimes(1);
  });

  it('toggles and persists view transitions immediately', async () => {
    const fixture = await setup();
    const configService = TestBed.inject(ConfigService);
    const toggle = page.getByRole('switch', { name: 'View transitions' });

    await expect.element(toggle).toHaveAttribute('aria-checked', 'true');

    await toggle.click();
    fixture.detectChanges();

    expect(configService.config.signal().viewTransitions).toBe(false);
    expect(JSON.parse(localStorage.getItem(LocalStorage.CONFIG) ?? '{}').viewTransitions).toBe(
      false,
    );
    await expect.element(toggle).toHaveAttribute('aria-checked', 'false');
  });

  it('toggles and persists ripple effect immediately', async () => {
    const fixture = await setup();
    const configService = TestBed.inject(ConfigService);
    const toggle = page.getByRole('switch', { name: 'Ripple effect' });

    await expect.element(toggle).toHaveAttribute('aria-checked', 'true');

    await toggle.click();
    fixture.detectChanges();

    expect(configService.config.signal().rippleEffect).toBe(false);
    expect(document.documentElement.classList.contains('no-ripple')).toBe(true);
    expect(JSON.parse(localStorage.getItem(LocalStorage.CONFIG) ?? '{}').rippleEffect).toBe(false);
    await expect.element(toggle).toHaveAttribute('aria-checked', 'false');
  });

  it('toggles and persists prevent overscroll immediately', async () => {
    const fixture = await setup();
    const configService = TestBed.inject(ConfigService);
    const toggle = page.getByRole('switch', { name: 'Prevent overscroll' });

    await expect.element(toggle).toHaveAttribute('aria-checked', 'true');

    await toggle.click();
    fixture.detectChanges();

    expect(configService.config.signal().preventOverscroll).toBe(false);
    expect(document.documentElement.classList.contains('allow-overscroll')).toBe(true);
    expect(JSON.parse(localStorage.getItem(LocalStorage.CONFIG) ?? '{}').preventOverscroll).toBe(
      false,
    );
    await expect.element(toggle).toHaveAttribute('aria-checked', 'false');
  });

  it('toggles a switch when clicking its label, description, or row area', async () => {
    const fixture = await setup();
    const viewTransitionsToggle = page.getByRole('switch', { name: 'View transitions' });
    const rippleToggle = page.getByRole('switch', { name: 'Ripple effect' });
    const overscrollToggle = page.getByRole('switch', { name: 'Prevent overscroll' });

    // Clicking the label text toggles the switch.
    await page.getByText('View transitions', { exact: true }).click();
    fixture.detectChanges();
    await expect.element(viewTransitionsToggle).toHaveAttribute('aria-checked', 'false');

    // Clicking the description text toggles the switch.
    await page.getByText('Show ink ripple feedback when tapping buttons and list items.').click();
    fixture.detectChanges();
    await expect.element(rippleToggle).toHaveAttribute('aria-checked', 'false');

    // Clicking the row container itself toggles the switch.
    const overscrollRow = fixture.nativeElement.querySelector(
      'label.setting-row--toggle:has(#prevent-overscroll-label)',
    ) as HTMLLabelElement;
    overscrollRow.click();
    fixture.detectChanges();
    await expect.element(overscrollToggle).toHaveAttribute('aria-checked', 'false');
  });

  it('triggers Sync new and Sync all and disables them while syncing', async () => {
    const fixture = await setup({ isLoggedIn: true });
    const syncNewButton = page.getByRole('button', { name: 'Sync new' });
    const syncAllButton = page.getByRole('button', { name: 'Sync all' });

    await syncNewButton.click();
    expect(syncNewSpy).toHaveBeenCalledWith({ showSyncingSnackbar: true });

    await syncAllButton.click();
    expect(syncAllSpy).toHaveBeenCalledWith({ showSyncingSnackbar: true });

    isSyncingSignal.set(true);
    fixture.detectChanges();

    await expect.element(syncNewButton).toBeDisabled();
    await expect.element(syncAllButton).toBeDisabled();
  });

  it('disables Check for updates with a hint when the service worker is unavailable', async () => {
    await setup({ serviceWorkerEnabled: false });

    const button = page.getByRole('button', { name: 'Check for updates' });
    await expect.element(button).toBeDisabled();
    await expect
      .element(
        page.getByText(
          'Update checks are only available in production builds with service worker support.',
        ),
      )
      .toBeVisible();
  });

  it('shows checking, downloading, and install states during an update check without changing the description', async () => {
    let resolveCheck!: (value: boolean) => void;
    const fixture = await setup({ serviceWorkerEnabled: true });
    mockSwUpdate.checkForUpdate.mockImplementation(
      () => new Promise<boolean>((resolve) => (resolveCheck = resolve)),
    );

    const staticDescription = 'Check if a newer version of Trakify is ready to install.';
    const checkButton = page.getByRole('button', { name: 'Check for updates' });
    await expect.element(checkButton).toBeEnabled();
    await expect.element(page.getByText(staticDescription)).toBeVisible();
    const initialButtonTop = checkButton.element().getBoundingClientRect().top;

    await checkButton.click();
    fixture.detectChanges();

    const checkingButton = page.getByRole('button', { name: 'Checking...' });
    await expect.element(checkingButton).toBeDisabled();
    await expect.element(checkingButton).toHaveAttribute('aria-busy', 'true');
    await expect.element(page.getByText(staticDescription)).toBeVisible();
    expect(checkingButton.element().getBoundingClientRect().top).toBe(initialButtonTop);
    expect(fixture.nativeElement.querySelector('.action-button mat-spinner')).toBeTruthy();

    mockSwUpdate.versionUpdates.next({ type: 'VERSION_DETECTED' });
    fixture.detectChanges();

    const downloadingButton = page.getByRole('button', { name: 'Downloading...' });
    await expect.element(downloadingButton).toBeDisabled();
    await expect.element(downloadingButton).toHaveAttribute('aria-busy', 'true');
    await expect.element(page.getByText(staticDescription)).toBeVisible();
    expect(downloadingButton.element().getBoundingClientRect().top).toBe(initialButtonTop);
    expect(fixture.nativeElement.querySelector('.action-button mat-spinner')).toBeTruthy();

    mockSwUpdate.versionUpdates.next({ type: 'VERSION_READY' });
    resolveCheck(true);
    await fixture.whenStable();
    fixture.detectChanges();

    const installButton = page.getByRole('button', { name: 'Install update' });
    await expect.element(installButton).toBeEnabled();
    await expect.element(page.getByText(staticDescription)).toBeVisible();
    expect(installButton.element().getBoundingClientRect().top).toBe(initialButtonTop);
    expect(fixture.nativeElement.querySelector('.action-button mat-spinner')).toBeNull();

    await installButton.click();
    await fixture.whenStable();

    expect(mockSwUpdate.activateUpdate).toHaveBeenCalledTimes(1);
    expect(reloadSpy).toHaveBeenCalledTimes(1);
  });

  function measureButtonIconSpacing(
    button: Element,
    iconSelector: string,
  ): { leadingInset: number; gap: number } {
    const icon = button.querySelector(iconSelector) as HTMLElement;
    const label = button.querySelector('.mdc-button__label') as HTMLElement;
    return {
      leadingInset: icon.getBoundingClientRect().left - button.getBoundingClientRect().left,
      gap: label.getBoundingClientRect().left - icon.getBoundingClientRect().right,
    };
  }

  it('keeps standard button icon spacing between the spinner and label while downloading', async () => {
    let resolveCheck!: (value: boolean) => void;
    const fixture = await setup({ serviceWorkerEnabled: true });
    mockSwUpdate.checkForUpdate.mockImplementation(
      () => new Promise<boolean>((resolve) => (resolveCheck = resolve)),
    );

    const checkButton = page.getByRole('button', { name: 'Check for updates' });
    const idleSpacing = measureButtonIconSpacing(checkButton.element(), 'mat-icon');

    await checkButton.click();
    mockSwUpdate.versionUpdates.next({ type: 'VERSION_DETECTED' });
    fixture.detectChanges();

    const downloadingButton = page.getByRole('button', { name: 'Downloading...' });
    await expect.element(downloadingButton).toBeVisible();

    const busySpacing = measureButtonIconSpacing(downloadingButton.element(), 'mat-spinner');

    resolveCheck(false);
    await fixture.whenStable();

    expect(idleSpacing.gap).toBeCloseTo(8, 0);
    expect(busySpacing.gap).toBeCloseTo(idleSpacing.gap, 0);
    expect(busySpacing.leadingInset).toBeCloseTo(idleSpacing.leadingInset, 0);
  });

  it('re-enables Check for updates when no update is available', async () => {
    let resolveCheck!: (value: boolean) => void;
    const fixture = await setup({ serviceWorkerEnabled: true });
    mockSwUpdate.checkForUpdate.mockImplementation(
      () => new Promise<boolean>((resolve) => (resolveCheck = resolve)),
    );

    await page.getByRole('button', { name: 'Check for updates' }).click();
    fixture.detectChanges();

    await expect.element(page.getByRole('button', { name: 'Checking...' })).toBeDisabled();

    resolveCheck(false);
    await fixture.whenStable();
    fixture.detectChanges();

    await expect.element(page.getByRole('button', { name: 'Check for updates' })).toBeEnabled();
  });

  it('reloads the app when Refresh is clicked', async () => {
    await setup();

    await page.getByRole('button', { name: 'Refresh' }).click();
    expect(reloadSpy).toHaveBeenCalledTimes(1);
  });
});
