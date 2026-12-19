// Hand-drawn line icons in a 24px grid (stroke = currentColor).
const P: Record<string, string> = {
  plus: 'M12 5v14M5 12h14',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20a7.5 7.5 0 0 1 15 0',
  monitor: 'M4 5h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM9 21h6M12 17v4',
  moon: 'M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z',
  info: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v5M12 8h.01',
  alert: 'M10.3 4.9 3.4 17a2 2 0 0 0 1.7 3h13.8a2 2 0 0 0 1.7-3L13.7 4.9a2 2 0 0 0-3.4 0zM12 10v4M12 17h.01',
  search: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM15.5 15.5 20 20',
  inbox: 'M4 13l2.5-7h11L20 13v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-5zM4 13h4.5l1 2h5l1-2H20',
  upcoming: 'M5 6h14a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1zM4 10h16M8 4v4M16 4v4M8 14h2M14 14h2M8 17h2',
  filters: 'M7 5h10M5 12h14M9 19h6',
  grid: 'M5 5h5v5H5zM14 5h5v5h-5zM5 14h5v5H5zM14 14h5v5h-5z',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  checkCircle: 'M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM8.5 12.2l2.5 2.5 4.5-5',
  hash: 'M9 4 7 20M17 4l-2 16M4.5 9h16M3.5 15h16',
  tag: 'M4 12.6V5a1 1 0 0 1 1-1h7.6l7.4 7.4a1 1 0 0 1 0 1.4l-6.2 6.2a1 1 0 0 1-1.4 0L4 12.6zM8.5 8.5h.01',
  flag: 'M6 21V4M6 4h11l-2 4 2 4H6',
  calendar: 'M5 6h14a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1zM4 10h16M8 4v4M16 4v4',
  alarm: 'M12 21a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM12 9v4l2.5 2.5M5 3 2.5 5.5M19 3l2.5 2.5',
  repeat: 'M17 2l3 3-3 3M4 11V9a4 4 0 0 1 4-4h12M7 22l-3-3 3-3M20 13v2a4 4 0 0 1-4 4H4',
  dots: 'M5 12a1 1 0 1 0 2 0a1 1 0 1 0-2 0M11 12a1 1 0 1 0 2 0a1 1 0 1 0-2 0M17 12a1 1 0 1 0 2 0a1 1 0 1 0-2 0',
  grip: 'M8 5.5a1 1 0 1 0 2 0 1 1 0 1 0-2 0M8 12a1 1 0 1 0 2 0 1 1 0 1 0-2 0M8 18.5a1 1 0 1 0 2 0 1 1 0 1 0-2 0M14 5.5a1 1 0 1 0 2 0 1 1 0 1 0-2 0M14 12a1 1 0 1 0 2 0 1 1 0 1 0-2 0M14 18.5a1 1 0 1 0 2 0 1 1 0 1 0-2 0',
  edit: 'M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4',
  trash: 'M5 7h14M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  close: 'M6 6l12 12M18 6 6 18',
  chevronDown: 'M6 9l6 6 6-6',
  chevronRight: 'M9 6l6 6-6 6',
  chevronLeft: 'M15 6l-6 6 6 6',
  chevronUp: 'M6 15l6-6 6 6',
  menu: 'M4 6h16M4 12h16M4 18h16',
  sidebar: 'M5 4h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM10 4v16',
  comment: 'M5 5h14a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H9l-4 3v-3H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z',
  sub: 'M7 4v10a3 3 0 0 0 3 3h8M15 14l3 3-3 3',
  settings: 'M10.4 3h3.2l.5 1.9 1.44.59 1.69-.99 2.27 2.27-.99 1.69.59 1.44 1.9.5v3.2l-1.9.5-.59 1.44.99 1.69-2.27 2.27-1.69-.99-1.44.59-.5 1.9h-3.2l-.5-1.9-1.44-.59-1.69.99-2.27-2.27.99-1.69-.59-1.44-1.9-.5v-3.2l1.9-.5.59-1.44-.99-1.69L6.77 4.5l1.69.99 1.44-.59zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  logout: 'M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 17l5-5-5-5M15 12H4',
  keyboard: 'M4 6h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1zM7 10h.01M10.5 10h.01M14 10h.01M17.5 10h.01M8 14h8',
  cloudUp:'M7 19h10a4 4 0 0 0 .6-7.96A6 6 0 0 0 6.2 10.1 4.5 4.5 0 0 0 7 19zM12 16.5v-5M9.75 13.5 12 11.25l2.25 2.25',
  refresh: 'M20 11a8 8 0 0 0-14.7-4.3L4 8M4 4v4h4M4 13a8 8 0 0 0 14.7 4.3L20 16M20 20v-4h-4',
  download: 'M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19h14',
  archive: 'M4 5h16v4H4zM5 9v10h14V9M10 13h4',
  list: 'M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01',
  board: 'M4 5h4v14H4zM10 5h4v10h-4zM16 5h4v7h-4z',
  sun: 'M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM12 1v2M12 21v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M1 12h2M21 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4',
  sofa: 'M5 11V8a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v3M3 13a2 2 0 0 1 4 0v2h10v-2a2 2 0 0 1 4 0v4H3v-4zM5 17v2M19 17v2',
  arrowRight: 'M5 12h14M13 6l6 6-6 6',
  arrowUp: 'M12 19V5M6 11l6-6 6 6',
  noDate: 'M5 5l14 14M6 6h-1a1 1 0 0 0-1 1v12a1 1 0 0 0 1 1h14M20 16V7a1 1 0 0 0-1-1H10M4 10h2M14 10h6',
  bell: 'M6 16V11a6 6 0 0 1 12 0v5l2 2H4l2-2zM10 20a2 2 0 0 0 4 0',
  chevronsUpDown: 'M7 15l5 5 5-5M7 9l5-5 5 5',
  deadline: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 3v9l5 3',
  later: 'M6 3h12M6 21h12M7 3v2a5 5 0 0 0 10 0V3M7 21v-2a5 5 0 0 1 10 0v2',
  timer: 'M12 22a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM12 10v4l2 2M10 2h4M12 2v4',
  plane: 'M22 2 11 13M22 2l-7 20-4-9-9-4 20-7z',
};

export function Icon({ name, size = 24, className, fill }: { name: string; size?: number; className?: string; fill?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={fill ?? 'none'}
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d={P[name] ?? ''} />
    </svg>
  );
}

/** The Today icon shows today's day of the month, like the original. */
export function TodayIcon({ size = 24 }: { size?: number }) {
  const d = new Date().getDate();
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} aria-hidden="true">
      <rect x="4" y="5" width="16" height="15" rx="2" />
      <path d="M4 9h16" />
      <text x="12" y="17.6" textAnchor="middle" fontSize="8" fontWeight="700" fill="currentColor" stroke="none">
        {d}
      </text>
    </svg>
  );
}
