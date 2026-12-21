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

interface Layout {
  autoReminder: number; // minutes before a timed task, -1 disables automatic reminders
  density: (typeof densities)[number];
  panel: 'inbox' | 'calendar';
  hidden: boolean;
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
      sidebarWidth: 248,
      panelWidth: 320,
      dockDetails: true,
    }),
    {
      name: 'ot.layout',
      // v2: Calendar shows only its month; the saved Month/Week/Day choice is dropped.
      version: 2,
      migrate: (saved) => {
        const { calMode: _, ...state } = saved as Layout & { calMode?: unknown };
        return state as Layout;
      },
    },
  ),
);
