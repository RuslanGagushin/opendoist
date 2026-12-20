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
export const shortcuts = ['inbox', 'upcoming', 'search', 'calendar', 'completed'] as const;
type Shortcut = (typeof shortcuts)[number];

interface Layout {
  autoReminder: number; // minutes before a timed task, -1 disables automatic reminders
  density: (typeof densities)[number];
  panel: 'inbox' | 'calendar';
  hidden: boolean;
  tabs: Shortcut[];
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
      tabs: ['inbox', 'upcoming', 'search'],
      sidebarWidth: 248,
      panelWidth: 320,
      dockDetails: true,
    }),
    { name: 'ot.layout' },
  ),
);
