import { useEffect, useState } from 'react';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export function useDetailLayout() {
  const dockDetails = useLayout(s => s.dockDetails);
  const [wide, setWide] = useState(() => window.innerWidth >= 1100);
  useEffect(() => {
    const resize = () => setWide(window.innerWidth >= 1100);
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, []);
  return { wide, dock: wide && dockDetails };
}

export const densities = ['Compact', 'Comfortable', 'Spacious'] as const;
/** How Calendar shows its days: the month's grid, one week, or one day. */
export type CalMode = 'month' | 'week' | 'day';

interface Layout {
  autoReminder: number; // minutes before a timed task, -1 disables automatic reminders
  density: (typeof densities)[number];
  panel: 'inbox' | 'calendar';
  hidden: boolean;
  calMode: CalMode;
  sidebarWidth: number;
  panelWidth: number;
  dockDetails: boolean;
}

export const useLayout = create<Layout>()(
  persist<Layout>(
    () => ({
      autoReminder: 0,
      density: 'Comfortable',
      panel: 'inbox',
      hidden: false,
      calMode: 'week',
      sidebarWidth: 248,
      panelWidth: 320,
      dockDetails: true,
    }),
    {
      name: 'ot.layout',
      // v1: Calendar opens at the week. Saved settings from before move there once; a later
      // switch to Month or Day is kept as the user leaves it.
      version: 1,
      migrate: (saved, from) => {
        const state = saved as Layout;
        return from < 1 ? { ...state, calMode: 'week' } : state;
      },
    },
  ),
);
