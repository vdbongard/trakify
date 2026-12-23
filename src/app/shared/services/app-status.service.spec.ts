import { TestBed } from '@angular/core/testing';
import { AppStatusService } from './app-status.service';
import { SwUpdate } from '@angular/service-worker';
import { Subject } from 'rxjs';
import { MatSnackBar } from '@angular/material/snack-bar';
import { RELOAD_APP } from '@shared/reload-app.token';

describe('AppStatusService', () => {
  let service: AppStatusService;
  let reloadSpy: ReturnType<typeof vi.fn>;
  let mockSwUpdate: {
    isEnabled: boolean;
    versionUpdates: Subject<{ type: string; version?: { hash: string } }>;
    unrecoverable: Subject<unknown>;
    checkForUpdate: ReturnType<typeof vi.fn>;
    activateUpdate: ReturnType<typeof vi.fn>;
  };
  let versionUpdates$: Subject<{ type: string; version?: { hash: string } }>;
  let unrecoverable$: Subject<unknown>;

  function createService(): AppStatusService {
    reloadSpy = vi.fn();
    TestBed.configureTestingModule({
      providers: [{ provide: RELOAD_APP, useValue: reloadSpy }],
    });
    TestBed.overrideProvider(SwUpdate, { useValue: mockSwUpdate });
    return TestBed.inject(AppStatusService);
  }

  describe('when SwUpdate is disabled', () => {
    beforeEach(() => {
      versionUpdates$ = new Subject();
      unrecoverable$ = new Subject();
      mockSwUpdate = {
        isEnabled: false,
        versionUpdates: versionUpdates$,
        unrecoverable: unrecoverable$,
        checkForUpdate: vi.fn(),
        activateUpdate: vi.fn(),
      };
      service = createService();
    });

    it('should not call checkForUpdate', () => {
      expect(mockSwUpdate.checkForUpdate).not.toHaveBeenCalled();
    });

    it('exposes isUpdateCheckEnabled as false and skips manual checkForUpdate', async () => {
      const snackBar = TestBed.inject(MatSnackBar);
      const openSpy = vi.spyOn(snackBar, 'open');

      expect(service.isUpdateCheckEnabled).toBe(false);
      await service.checkForUpdate();

      expect(mockSwUpdate.checkForUpdate).not.toHaveBeenCalled();
      expect(openSpy).not.toHaveBeenCalled();
      expect(service.updateStatus()).toBe('idle');
    });
  });

  describe('when SwUpdate is enabled', () => {
    beforeEach(() => {
      versionUpdates$ = new Subject();
      unrecoverable$ = new Subject();
      mockSwUpdate = {
        isEnabled: true,
        versionUpdates: versionUpdates$,
        unrecoverable: unrecoverable$,
        checkForUpdate: vi.fn().mockResolvedValue(false),
        activateUpdate: vi.fn().mockResolvedValue(undefined),
      };
      service = createService();
    });

    it('should be created', () => {
      expect(service).toBeTruthy();
    });

    describe('checkForUpdate', () => {
      it('should show snackbar when no update available', async () => {
        const snackBar = TestBed.inject(MatSnackBar);
        const openSpy = vi.spyOn(snackBar, 'open');
        await service.checkForUpdate();
        expect(openSpy).toHaveBeenCalledWith('No new version available', undefined, {
          duration: 2000,
        });
        expect(service.updateStatus()).toBe('idle');
      });

      it('should not show snackbar when update is available', async () => {
        mockSwUpdate.checkForUpdate = vi.fn().mockResolvedValue(true);
        const snackBar = TestBed.inject(MatSnackBar);
        const openSpy = vi.spyOn(snackBar, 'open');
        await service.checkForUpdate();
        expect(openSpy).not.toHaveBeenCalled();
      });

      it('transitions through checking, downloading, and ready during an update check', async () => {
        let resolveCheck!: (value: boolean) => void;
        mockSwUpdate.checkForUpdate = vi.fn(
          () => new Promise<boolean>((resolve) => (resolveCheck = resolve)),
        );

        expect(service.isUpdateCheckEnabled).toBe(true);
        expect(service.updateStatus()).toBe('idle');

        const firstCheck = service.checkForUpdate();
        expect(service.updateStatus()).toBe('checking');

        // Overlapping checks while checking are ignored.
        await service.checkForUpdate();
        expect(mockSwUpdate.checkForUpdate).toHaveBeenCalledTimes(1);

        versionUpdates$.next({ type: 'VERSION_DETECTED' });
        expect(service.updateStatus()).toBe('downloading');

        // Overlapping checks while downloading are ignored.
        await service.checkForUpdate();
        expect(mockSwUpdate.checkForUpdate).toHaveBeenCalledTimes(1);

        versionUpdates$.next({ type: 'VERSION_READY' });
        expect(service.updateStatus()).toBe('ready');

        resolveCheck(true);
        await firstCheck;
        expect(service.updateStatus()).toBe('ready');
      });

      it('does not show no-update snackbar if installation fails during a manual check', async () => {
        let resolveCheck!: (value: boolean) => void;
        mockSwUpdate.checkForUpdate = vi.fn(
          () => new Promise<boolean>((resolve) => (resolveCheck = resolve)),
        );
        const snackBar = TestBed.inject(MatSnackBar);
        const openSpy = vi.spyOn(snackBar, 'open');

        const checkPromise = service.checkForUpdate();
        versionUpdates$.next({ type: 'VERSION_DETECTED' });
        expect(service.updateStatus()).toBe('downloading');

        versionUpdates$.next({ type: 'VERSION_INSTALLATION_FAILED' });
        expect(service.updateStatus()).toBe('idle');

        resolveCheck(false);
        await checkPromise;

        await vi.waitFor(() => {
          expect(openSpy).toHaveBeenCalledWith('Failed to install app version', undefined, {
            duration: 2000,
          });
        });
        expect(openSpy).not.toHaveBeenCalledWith('No new version available', undefined, {
          duration: 2000,
        });
      });

      it('resets downloading status to idle if checkForUpdate resolves without VERSION_READY', async () => {
        let resolveCheck!: (value: boolean) => void;
        mockSwUpdate.checkForUpdate = vi.fn(
          () => new Promise<boolean>((resolve) => (resolveCheck = resolve)),
        );

        const checkPromise = service.checkForUpdate();
        versionUpdates$.next({ type: 'VERSION_DETECTED' });
        expect(service.updateStatus()).toBe('downloading');

        resolveCheck(true);
        await checkPromise;

        expect(service.updateStatus()).toBe('idle');
      });

      it('handles checkForUpdate errors with a snackbar and resets status to idle', async () => {
        mockSwUpdate.checkForUpdate = vi.fn().mockRejectedValue(new Error('network error'));
        const snackBar = TestBed.inject(MatSnackBar);
        const openSpy = vi.spyOn(snackBar, 'open');

        await service.checkForUpdate();

        expect(openSpy).toHaveBeenCalledWith('Failed to check for updates', undefined, {
          duration: 2000,
        });
        expect(service.updateStatus()).toBe('idle');
      });
    });

    describe('activateUpdate', () => {
      it('activates the service worker update and reloads the app', async () => {
        await service.activateUpdate();

        expect(mockSwUpdate.activateUpdate).toHaveBeenCalledTimes(1);
        expect(reloadSpy).toHaveBeenCalledTimes(1);
      });

      it('ignores concurrent activateUpdate calls and still reloads if activation rejects', async () => {
        let rejectActivate!: (error: Error) => void;
        mockSwUpdate.activateUpdate = vi.fn(
          () => new Promise<void>((_, reject) => (rejectActivate = reject)),
        );

        const firstActivation = service.activateUpdate();
        await service.activateUpdate();
        expect(mockSwUpdate.activateUpdate).toHaveBeenCalledTimes(1);

        rejectActivate(new Error('activation failed'));
        await firstActivation;

        expect(reloadSpy).toHaveBeenCalledTimes(1);
      });
    });

    describe('version updates', () => {
      it('sets status to downloading on background VERSION_DETECTED without a snackbar', () => {
        const snackBar = TestBed.inject(MatSnackBar);
        const openSpy = vi.spyOn(snackBar, 'open');

        versionUpdates$.next({ type: 'VERSION_DETECTED' });

        expect(service.updateStatus()).toBe('downloading');
        expect(openSpy).not.toHaveBeenCalled();
      });

      it('should show snackbar and mark status ready on VERSION_READY', async () => {
        const snackBar = TestBed.inject(MatSnackBar);
        const openSpy = vi.spyOn(snackBar, 'open');
        versionUpdates$.next({ type: 'VERSION_READY' });
        expect(service.updateStatus()).toBe('ready');
        await vi.waitFor(() => {
          expect(openSpy).toHaveBeenCalledWith('New version available', 'Update', {
            duration: 6000,
          });
        });
      });

      it('should show snackbar and reset status to idle on VERSION_INSTALLATION_FAILED', async () => {
        const snackBar = TestBed.inject(MatSnackBar);
        const openSpy = vi.spyOn(snackBar, 'open');
        versionUpdates$.next({ type: 'VERSION_DETECTED' });
        versionUpdates$.next({ type: 'VERSION_INSTALLATION_FAILED' });
        expect(service.updateStatus()).toBe('idle');
        await vi.waitFor(() => {
          expect(openSpy).toHaveBeenCalledWith('Failed to install app version', undefined, {
            duration: 2000,
          });
        });
      });

      it('should not show snackbar on NO_NEW_VERSION_DETECTED', () => {
        vi.spyOn(console, 'log').mockImplementation(() => {});
        const snackBar = TestBed.inject(MatSnackBar);
        const openSpy = vi.spyOn(snackBar, 'open');
        versionUpdates$.next({ type: 'NO_NEW_VERSION_DETECTED', version: { hash: 'abc123' } });
        expect(openSpy).not.toHaveBeenCalled();
      });
    });

    describe('unrecoverable error', () => {
      it('should show snackbar with reload action', async () => {
        const snackBar = TestBed.inject(MatSnackBar);
        const openSpy = vi.spyOn(snackBar, 'open');
        unrecoverable$.next({});
        await vi.waitFor(() => {
          expect(openSpy).toHaveBeenCalledWith('An error occurred', 'Reload');
        });
      });
    });
  });
});
