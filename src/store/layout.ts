import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export const calendarModes = ['Month', 'Week', 'Day', 'Agenda'] as const;
export const densities = ['Compact', 'Comfortable', 'Spacious'] as const;
export const shortcuts = ['inbox', 'upcoming', 'search', 'calendar', 'completed'] as const;
type Shortcut = (typeof shortcuts)[number];

interface Layout {
  density: (typeof densities)[number];
  panel: 'inbox' | 'calendar';
  hidden: boolean;
  mode: (typeof calendarModes)[number];
  tabs: Shortcut[];
  summary: boolean;
}

export const useLayout = create<Layout>()(
  persist<Layout>(
    () => ({
      density: 'Comfortable',
      panel: 'inbox',
      hidden: false,
      mode: 'Month',
      tabs: ['inbox', 'upcoming', 'search'],
      summary: false,
    }),
    { name: 'ot.layout' },
  ),
);
