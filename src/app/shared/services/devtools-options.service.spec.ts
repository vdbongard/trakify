import { TestBed } from '@angular/core/testing';
import { DevtoolsOptionsService } from './devtools-options.service';

describe('DevtoolsOptionsService', () => {
  let service: DevtoolsOptionsService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(DevtoolsOptionsService);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('should return true when debug=1 is in URL', () => {
    vi.spyOn(URLSearchParams.prototype, 'get').mockReturnValue('1');
    expect(service.isDebug()).toBe(true);
  });
});
