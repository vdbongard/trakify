import { TestBed } from '@angular/core/testing';
import { AppStatusService } from './app-status.service';
import { SwUpdate } from '@angular/service-worker';
import { Subject } from 'rxjs';
import { MatSnackBar } from '@angular/material/snack-bar';

describe('AppStatusService', () => {
  let service: AppStatusService;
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
    TestBed.configureTestingModule({});
    TestBed.overrideProvider(SwUpdate, { useValue: mockSwUpdate });
    return TestBed.inject(AppStatusService);
  }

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

    describe('checkForUpdate', () => {
      it('should show snackbar when no update available', async () => {
        const snackBar = TestBed.inject(MatSnackBar);
        const openSpy = vi.spyOn(snackBar, 'open');
        await service.checkForUpdate();
        expect(openSpy).toHaveBeenCalledWith('No new version available', undefined, {
          duration: 2000,
        });
      });
    });

    describe('version updates', () => {
      it('should show snackbar on VERSION_INSTALLATION_FAILED', () => {
        const snackBar = TestBed.inject(MatSnackBar);
        const openSpy = vi.spyOn(snackBar, 'open');
        versionUpdates$.next({ type: 'VERSION_INSTALLATION_FAILED' });
        expect(openSpy).toHaveBeenCalledWith('Failed to install app version', undefined, {
          duration: 2000,
        });
      });
    });

    describe('unrecoverable error', () => {
      it('should show snackbar with reload action', () => {
        const snackBar = TestBed.inject(MatSnackBar);
        const openSpy = vi.spyOn(snackBar, 'open');
        unrecoverable$.next({});
        expect(openSpy).toHaveBeenCalledWith('An error occurred', 'Reload');
      });
    });
  });
});
