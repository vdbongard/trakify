import { initializeApp } from '@angular/fire/app';
import { getAnalytics, isSupported, logEvent } from '@angular/fire/analytics';
import { firebaseConfig } from './firebase';

export type TrackScreenView = (screen: string) => void;

export async function createScreenViewTracker(): Promise<TrackScreenView | null> {
  if (!(await isSupported())) return null;
  const app = initializeApp(firebaseConfig);
  const analytics = getAnalytics(app);
  return (screen: string): void => {
    logEvent(analytics, 'screen_view', {
      firebase_screen: screen,
      firebase_screen_class: screen,
    });
  };
}
