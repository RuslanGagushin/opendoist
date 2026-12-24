import { create } from 'zustand';

/**
 * Window chrome state that only the shell reads: the current view's title and kind, and
 * whether its large heading has scrolled out of sight (then the top bar shows it), and the day
 * Upcoming has marked (quick add from there starts on that day).
 */
export const useChrome = create<{ title: string; kind: string; condensed: boolean; day: string }>(() => ({
  title: '',
  kind: '',
  condensed: false,
  day: '',
}));
