import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Router } from '@angular/router';
import { provideTanStackQuery, QueryClient } from '@tanstack/angular-query';
import { EMPTY, of, Subject, throwError } from 'rxjs';
import { queryKeys } from '@shared/query-keys';
import type { List, ListItem } from '@type/TraktList';
import { DialogService } from './dialog.service';
import { ShowService } from '../../pages/shows/data/show.service';
import { ListService } from '../../pages/lists/data/list.service';
import { ListApiService } from '../../pages/lists/data/list.api.service';
import { SyncService } from './sync.service';
import { ViewTransitionService } from './view-transition.service';
import { AddListDialogComponent } from '../components/add-list-dialog/add-list-dialog.component';
import { ConfirmDialogComponent } from '../components/confirm-dialog/confirm-dialog.component';
import { ListDialogComponent } from '../components/list-dialog/list-dialog.component';
import { ListItemsDialogComponent } from '../../pages/lists/ui/list-items-dialog/list-items-dialog.component';
import { VideoDialogComponent } from '../components/video-dialog/video-dialog.component';

describe('DialogService', () => {
  let service: DialogService;
  let queryClient: QueryClient;

  let dialogMock: {
    open: ReturnType<typeof vi.fn>;
  };

  let routerMock: {
    navigateByUrl: ReturnType<typeof vi.fn>;
  };

  let snackBarMock: {
    open: ReturnType<typeof vi.fn>;
  };

  let listServiceMock: {
    lists: ReturnType<typeof signal>;
    getListItems: ReturnType<typeof vi.fn>;
    addShowsToList: ReturnType<typeof vi.fn>;
    removeShowsFromList: ReturnType<typeof vi.fn>;
    addList: ReturnType<typeof vi.fn>;
  };

  let showServiceMock: {
    showsTranslated: ReturnType<typeof vi.fn>;
  };

  let syncServiceMock: {
    syncNew: ReturnType<typeof vi.fn>;
  };

  const listA = {
    ids: {
      trakt: 101,
      slug: 'favorites',
    },
    name: 'Favorites',
  } as never;

  const listB = {
    ids: {
      trakt: 202,
      slug: 'to-watch',
    },
    name: 'To Watch',
  } as never;

  const showA = {
    ids: {
      trakt: 7,
    },
    title: 'Alpha',
  } as never;

  const showB = {
    ids: {
      trakt: 9,
    },
    title: 'Beta',
  } as never;

  const emptyListResponse = {
    not_found: {
      shows: [],
    },
  } as never;

  const notFoundResponse = {
    not_found: {
      shows: [{ ids: { trakt: 7 } }],
    },
  } as never;

  beforeEach(() => {
    dialogMock = {
      open: vi.fn(() => ({
        afterClosed: vi.fn(() => of(undefined)),
      })),
    };

    routerMock = {
      navigateByUrl: vi.fn(() => Promise.resolve(true)),
    };

    snackBarMock = {
      open: vi.fn(() => ({
        onAction: vi.fn(() => EMPTY),
      })),
    };

    listServiceMock = {
      lists: signal([listA, listB]),
      getListItems: vi.fn((slug: string) => {
        if (slug === 'favorites') {
          return [{ show: { ids: { trakt: 7 } } }];
        }
        return [{ show: { ids: { trakt: 42 } } }];
      }),
      addShowsToList: vi.fn(() => of(emptyListResponse)),
      removeShowsFromList: vi.fn(() => of(emptyListResponse)),
      addList: vi.fn(() => of({ ids: { slug: 'my-list' } })),
    };

    showServiceMock = {
      showsTranslated: vi.fn(() => [showB, showA]),
    };

    syncServiceMock = {
      syncNew: vi.fn(async () => undefined),
    };

    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
        mutations: { retry: false },
      },
    });

    TestBed.configureTestingModule({
      providers: [
        provideTanStackQuery(() => queryClient),
        { provide: MatDialog, useValue: dialogMock },
        { provide: Router, useValue: routerMock },
        { provide: MatSnackBar, useValue: snackBarMock },
        { provide: ListService, useValue: listServiceMock },
        { provide: ListApiService, useValue: listServiceMock },
        { provide: ShowService, useValue: showServiceMock },
        { provide: SyncService, useValue: syncServiceMock },
      ],
    });

    service = TestBed.inject(DialogService);
  });

  afterEach(() => {
    queryClient.clear();
    vi.restoreAllMocks();
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  describe('manageLists', () => {
    it('should expose a promise seam', async () => {
      const promise = service.manageLists(7);

      expect(promise).toBeInstanceOf(Promise);
      await promise;
    });

    it('should open list dialog with selected list ids', async () => {
      service.manageLists(7);

      await vi.waitFor(() => {
        expect(dialogMock.open).toHaveBeenCalled();
      });

      expect(dialogMock.open).toHaveBeenCalledWith(ListDialogComponent, {
        width: '250px',
        data: {
          showId: 7,
          lists: [listA, listB],
          listIds: [101],
        },
      });
    });

    it('should add and remove list memberships then sync when confirmed', async () => {
      dialogMock.open.mockReturnValueOnce({
        afterClosed: vi.fn(() =>
          of({
            added: [101],
            removed: [202],
          }),
        ),
      });

      service.manageLists(7);

      await vi.waitFor(() => {
        expect(listServiceMock.addShowsToList).toHaveBeenCalled();
      });

      expect(listServiceMock.addShowsToList).toHaveBeenCalledWith(101, [7]);
      expect(listServiceMock.removeShowsFromList).toHaveBeenCalledWith(202, [7]);
      expect(syncServiceMock.syncNew).toHaveBeenCalled();
    });

    it('updates listItems optimistically while in flight and rolls back on error', async () => {
      const addResponse$ = new Subject<unknown>();
      listServiceMock.addShowsToList.mockReturnValueOnce(addResponse$);
      queryClient.setQueryData<ListItem[]>(queryKeys.listItems(101), []);
      queryClient.setQueryData<ListItem[]>(queryKeys.listItems(202), [
        {
          id: 7,
          listed_at: '2026-01-01T00:00:00.000Z',
          notes: null,
          rank: 1,
          show: showA,
          type: 'show',
        },
      ]);
      dialogMock.open.mockReturnValueOnce({
        afterClosed: vi.fn(() => of({ added: [101], removed: [202] })),
      });

      const promise = service.manageLists(7);

      await vi.waitFor(() => {
        expect(listServiceMock.addShowsToList).toHaveBeenCalled();
      });
      expect(
        queryClient
          .getQueryData<ListItem[]>(queryKeys.listItems(101))
          ?.map((i) => i.show.ids.trakt),
      ).toEqual([7]);
      expect(queryClient.getQueryData<ListItem[]>(queryKeys.listItems(202))).toEqual([]);

      addResponse$.error(new Error('list update failed'));
      await promise;

      expect(queryClient.getQueryData<ListItem[]>(queryKeys.listItems(101))).toEqual([]);
      expect(
        queryClient
          .getQueryData<ListItem[]>(queryKeys.listItems(202))
          ?.map((i) => i.show.ids.trakt),
      ).toEqual([7]);
      expect(syncServiceMock.syncNew).not.toHaveBeenCalled();
    });

    it('should do nothing when dialog closes without result', () => {
      dialogMock.open.mockReturnValueOnce({
        afterClosed: vi.fn(() => of(undefined)),
      });

      service.manageLists(7);

      expect(listServiceMock.addShowsToList).not.toHaveBeenCalled();
      expect(listServiceMock.removeShowsFromList).not.toHaveBeenCalled();
      expect(syncServiceMock.syncNew).not.toHaveBeenCalled();
    });

    it('should skip sync when confirmed without changes', async () => {
      dialogMock.open.mockReturnValueOnce({
        afterClosed: vi.fn(() =>
          of({
            added: [],
            removed: [],
          }),
        ),
      });

      await service.manageLists(7);

      expect(listServiceMock.addShowsToList).not.toHaveBeenCalled();
      expect(listServiceMock.removeShowsFromList).not.toHaveBeenCalled();
      expect(syncServiceMock.syncNew).not.toHaveBeenCalled();
    });

    it('should report not_found results from list updates', async () => {
      const onErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      listServiceMock.addShowsToList.mockReturnValueOnce(of(notFoundResponse));
      dialogMock.open.mockReturnValueOnce({
        afterClosed: vi.fn(() =>
          of({
            added: [101],
            removed: [],
          }),
        ),
      });

      service.manageLists(7);

      await vi.waitFor(() => {
        expect(onErrorSpy).toHaveBeenCalled();
      });

      expect(snackBarMock.open).toHaveBeenCalledWith('Show(s) not found', 'Reload', {
        duration: 6000,
      });
    });

    it('should handle upstream errors while loading lists', async () => {
      const onErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      listServiceMock.getListItems.mockImplementationOnce(() => {
        throw new Error('boom');
      });

      service.manageLists(7);

      await vi.waitFor(() => {
        expect(onErrorSpy).toHaveBeenCalled();
      });

      expect(snackBarMock.open).toHaveBeenCalledWith('boom', 'Reload', {
        duration: 6000,
      });
    });
  });

  describe('manageListItems', () => {
    it('should expose a promise seam', async () => {
      const promise = service.manageListItems(listA);

      expect(promise).toBeInstanceOf(Promise);
      await promise;
    });

    it('should return early when list is missing', () => {
      service.manageListItems(undefined);

      expect(dialogMock.open).not.toHaveBeenCalled();
    });

    it('should open list items dialog with alphabetically sorted shows', async () => {
      listServiceMock.getListItems.mockReturnValueOnce([{ show: showA }]);

      await service.manageListItems(listA);

      expect(dialogMock.open).toHaveBeenCalledWith(ListItemsDialogComponent, {
        width: '500px',
        data: {
          list: listA,
          listItems: [{ show: showA }],
          shows: [showA, showB],
        },
      });
    });

    it('should add and remove items then sync when confirmed', async () => {
      dialogMock.open.mockReturnValueOnce({
        afterClosed: vi.fn(() =>
          of({
            added: [7],
            removed: [9],
          }),
        ),
      });

      await service.manageListItems(listA);

      expect(listServiceMock.addShowsToList).toHaveBeenCalledWith(101, [7]);
      expect(listServiceMock.removeShowsFromList).toHaveBeenCalledWith(101, [9]);
      expect(syncServiceMock.syncNew).toHaveBeenCalled();
    });

    it('updates listItems optimistically in manageListItems and rolls back on error', async () => {
      const addResponse$ = new Subject<unknown>();
      listServiceMock.addShowsToList.mockReturnValueOnce(addResponse$);
      const initialItems: ListItem[] = [
        {
          id: 9,
          listed_at: '2026-01-01T00:00:00.000Z',
          notes: null,
          rank: 1,
          show: showB,
          type: 'show',
        },
      ];
      queryClient.setQueryData<ListItem[]>(queryKeys.listItems(101), initialItems);
      dialogMock.open.mockReturnValueOnce({
        afterClosed: vi.fn(() => of({ added: [7], removed: [9] })),
      });

      const promise = service.manageListItems(listA);

      await vi.waitFor(() => {
        expect(listServiceMock.addShowsToList).toHaveBeenCalled();
      });
      expect(
        queryClient
          .getQueryData<ListItem[]>(queryKeys.listItems(101))
          ?.map((i) => i.show.ids.trakt),
      ).toEqual([7]);

      addResponse$.error(new Error('failed'));
      await promise;

      expect(queryClient.getQueryData<ListItem[]>(queryKeys.listItems(101))).toEqual(initialItems);
      expect(syncServiceMock.syncNew).not.toHaveBeenCalled();
    });

    it('should do nothing when list items dialog closes without result', () => {
      dialogMock.open.mockReturnValueOnce({
        afterClosed: vi.fn(() => of(undefined)),
      });

      service.manageListItems(listA);

      expect(listServiceMock.addShowsToList).not.toHaveBeenCalled();
      expect(listServiceMock.removeShowsFromList).not.toHaveBeenCalled();
      expect(syncServiceMock.syncNew).not.toHaveBeenCalled();
    });

    it('should skip sync when confirmed without changes', async () => {
      dialogMock.open.mockReturnValueOnce({
        afterClosed: vi.fn(() =>
          of({
            added: [],
            removed: [],
          }),
        ),
      });

      await service.manageListItems(listA);

      expect(listServiceMock.addShowsToList).not.toHaveBeenCalled();
      expect(listServiceMock.removeShowsFromList).not.toHaveBeenCalled();
      expect(syncServiceMock.syncNew).not.toHaveBeenCalled();
    });

    it('should report not_found results from list item updates', async () => {
      const onErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      listServiceMock.addShowsToList.mockReturnValueOnce(of(notFoundResponse));
      dialogMock.open.mockReturnValueOnce({
        afterClosed: vi.fn(() =>
          of({
            added: [7],
            removed: [],
          }),
        ),
      });

      await service.manageListItems(listA);

      expect(onErrorSpy).toHaveBeenCalled();
      expect(snackBarMock.open).toHaveBeenCalledWith('Show(s) not found', 'Reload', {
        duration: 6000,
      });
    });

    it('should handle errors from list items or shows loading', async () => {
      const onErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      listServiceMock.getListItems.mockImplementationOnce(() => {
        throw new Error('broken');
      });

      await service.manageListItems(listA);

      expect(onErrorSpy).toHaveBeenCalled();
      expect(snackBarMock.open).toHaveBeenCalledWith('broken', 'Reload', {
        duration: 6000,
      });
    });
  });

  describe('addList', () => {
    it('should expose a promise seam', async () => {
      const promise = service.addList();

      expect(promise).toBeInstanceOf(Promise);
      await promise;
    });

    it('should do nothing when add list dialog closes without result', () => {
      dialogMock.open.mockReturnValueOnce({
        afterClosed: vi.fn(() => of(undefined)),
      });

      service.addList();

      expect(listServiceMock.addList).not.toHaveBeenCalled();
      expect(syncServiceMock.syncNew).not.toHaveBeenCalled();
      expect(routerMock.navigateByUrl).not.toHaveBeenCalled();
    });

    it('should add list, sync, and navigate when result is provided', async () => {
      dialogMock.open.mockReturnValueOnce({
        afterClosed: vi.fn(() => of({ name: 'My List' })),
      });

      service.addList();
      await vi.waitFor(() => {
        expect(routerMock.navigateByUrl).toHaveBeenCalledWith('/lists?slug=my-list');
      });

      expect(dialogMock.open).toHaveBeenCalledWith(AddListDialogComponent);
      expect(listServiceMock.addList).toHaveBeenCalledWith({ name: 'My List' });
      expect(syncServiceMock.syncNew).toHaveBeenCalled();
    });

    it('adds list optimistically while in flight and rolls back on error', async () => {
      const addList$ = new Subject<List>();
      listServiceMock.addList.mockReturnValueOnce(addList$);
      queryClient.setQueryData<List[]>(queryKeys.lists(), [listA]);
      dialogMock.open.mockReturnValueOnce({
        afterClosed: vi.fn(() => of({ name: 'Weekend Binge' })),
      });

      const promise = service.addList();

      await vi.waitFor(() => {
        expect(listServiceMock.addList).toHaveBeenCalled();
      });
      expect(queryClient.getQueryData<List[]>(queryKeys.lists())?.map((l) => l.name)).toEqual([
        'Favorites',
        'Weekend Binge',
      ]);

      addList$.error(new Error('create failed'));
      await promise;

      expect(queryClient.getQueryData<List[]>(queryKeys.lists())).toEqual([listA]);
      expect(routerMock.navigateByUrl).not.toHaveBeenCalled();
    });

    it('skips syncNew when list add fails with server error', async () => {
      listServiceMock.addList.mockReturnValueOnce(throwError(() => new Error('server down')));
      dialogMock.open.mockReturnValueOnce({
        afterClosed: vi.fn(() => of({ name: 'Broken List' })),
      });

      await service.addList();

      expect(syncServiceMock.syncNew).not.toHaveBeenCalled();
      expect(snackBarMock.open).toHaveBeenCalledWith('server down', 'Reload', { duration: 6000 });
    });
  });

  describe('confirm', () => {
    it('should open confirm dialog and resolve boolean result', async () => {
      dialogMock.open.mockReturnValueOnce({
        afterClosed: vi.fn(() => of(true)),
      });

      const result = await service.confirm({
        title: 'Delete',
        message: 'Are you sure?',
        confirmButton: 'Delete',
      });

      expect(dialogMock.open).toHaveBeenCalledWith(ConfirmDialogComponent, {
        data: {
          title: 'Delete',
          message: 'Are you sure?',
          confirmButton: 'Delete',
        },
      });
      expect(result).toBe(true);
    });

    it('should resolve false when confirm dialog is cancelled', async () => {
      dialogMock.open.mockReturnValueOnce({
        afterClosed: vi.fn(() => of(false)),
      });

      const result = await service.confirm({
        title: 'Cancel',
        message: 'Do you wish to abort?',
        confirmButton: 'Leave',
      });

      expect(dialogMock.open).toHaveBeenCalledWith(ConfirmDialogComponent, {
        data: {
          title: 'Cancel',
          message: 'Do you wish to abort?',
          confirmButton: 'Leave',
        },
      });
      expect(result).toBe(false);
    });

    it('should resolve undefined when dialog is closed with no result', async () => {
      dialogMock.open.mockReturnValueOnce({
        afterClosed: vi.fn(() => of(undefined)),
      });

      const result = await service.confirm({
        title: 'Noop',
        message: 'Are you really sure?',
        confirmButton: 'Continue',
      });
      expect(dialogMock.open).toHaveBeenCalledWith(ConfirmDialogComponent, {
        data: {
          title: 'Noop',
          message: 'Are you really sure?',
          confirmButton: 'Continue',
        },
      });
      expect(result).toBe(undefined);
    });
  });

  describe('showTrailer', () => {
    it('should open video dialog with trailer data and darkened backdrop class', async () => {
      const dialogRef = {
        close: vi.fn(),
        afterClosed: vi.fn(() => of(undefined)),
      };
      dialogMock.open.mockReturnValueOnce(dialogRef);
      const trailer = {
        key: 'abcd',
      } as never;

      const result = await service.showTrailer(trailer);

      expect(dialogMock.open).toHaveBeenCalledWith(VideoDialogComponent, {
        width: '65rem',
        maxWidth: '100%',
        panelClass: 'video-dialog',
        backdropClass: 'video-dialog-backdrop',
        closeOnNavigation: false,
        data: {
          video: trailer,
        },
      });
      expect(result).toBe(dialogRef);
    });

    it('should wait for an active view transition to finish before opening the video dialog', async () => {
      const viewTransitionService = TestBed.inject(ViewTransitionService);
      let finishTransition!: () => void;
      const finished = new Promise<void>((resolve) => {
        finishTransition = resolve;
      });
      viewTransitionService.track({ finished } as ViewTransition);

      const dialogRef = {
        close: vi.fn(),
        afterClosed: vi.fn(() => of(undefined)),
      };
      dialogMock.open.mockReturnValueOnce(dialogRef);

      const openPromise = service.showTrailer({ key: 'abcd' } as never);
      await import('@shared/components/video-dialog/video-dialog.component');
      await Promise.resolve();

      expect(dialogMock.open).not.toHaveBeenCalled();

      finishTransition();
      const result = await openPromise;

      expect(dialogMock.open).toHaveBeenCalledTimes(1);
      expect(result).toBe(dialogRef);
    });

    it('should skip opening the video dialog when cancelled while waiting for a view transition', async () => {
      const viewTransitionService = TestBed.inject(ViewTransitionService);
      let finishTransition!: () => void;
      const finished = new Promise<void>((resolve) => {
        finishTransition = resolve;
      });
      viewTransitionService.track({ finished } as ViewTransition);

      let allowOpen = true;
      const openPromise = service.showTrailer({ key: 'abcd' } as never, () => allowOpen);
      await import('@shared/components/video-dialog/video-dialog.component');
      await Promise.resolve();

      allowOpen = false;
      finishTransition();
      const result = await openPromise;

      expect(dialogMock.open).not.toHaveBeenCalled();
      expect(result).toBeUndefined();
    });
  });
});
