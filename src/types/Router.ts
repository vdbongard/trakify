import { QueryParamsHandling } from '@angular/router';
import type { AppIconName } from '@core/media/app-icons';

export interface Link {
  name: string;
  url: string;
  icon?: AppIconName;
  queryParamsHandling?: QueryParamsHandling;
  prefetch?: () => void;
}
