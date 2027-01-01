const paths = {
  roster: 'M4 8h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2ZM5 5h14M8 2h8M9 13h6',
  evaluate: 'M3 20h18M6 16v-4m6 4V8m6 8v-5M15 5h6m-3-3v6',
  party: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM2 21v-2a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v2m1-18a4 4 0 0 1 0 8m1 3a5 5 0 0 1 4 5v2',
  import: 'M4 4h3l2-2h6l2 2h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2ZM12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z',
  clipboard: 'M8 4H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-2M8 2h8v5H8zM12 11v7m-3-3 3 3 3-3',
  backup: 'M5 3h12l4 4v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM8 3v6h8V3M7 21v-8h10v8',
  install: 'M12 3v12m-5-5 5 5 5-5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4',
  add: 'M12 4v16M4 12h16',
  next: 'M4 12h16m-7-7 7 7-7 7',
  apply: 'M4 19h8a5 5 0 0 0 5-5V4m-6 6 6-6 6 6',
  undo: 'M9 4 3 10l6 6M3 10h12a6 6 0 0 1 0 12h-3',
  down: 'm6 9 6 6 6-6',
  lock: 'M6 10h12a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2Zm1 0V7a5 5 0 0 1 10 0v3m-5 5v2',
  leaf: 'M5 19C-1 6 13 7 20 3c3 14-7 20-15 16Zm-2 3L15 10',
  spark: 'M10 4Q9 12 2 13q7 1 8 9 1-8 8-9-7-1-8-9Zm9-2v6m-3-3h6',
  heart: 'M12 21 3.8 13a5.9 5.9 0 0 1 8.2-8.5A5.9 5.9 0 0 1 20.2 13Z',
  pencil: 'm4 15 12-12a2 2 0 0 1 3 0l2 2a2 2 0 0 1 0 3L9 20l-7 2 2-7Zm10-10 5 5',
  trash: 'M3 6h18M9 6V3h6v3M5 6l1 14a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2l1-14M10 10v8m4-8v8',
  check: 'm4 12 5 5L20 6',
  compare: 'M3 7h17l-4-4m5 14H4l4 4',
  berry: 'M11 11Q10 4 15 2M12 5q6-2 9 4-7 2-9-4ZM8 21a5 5 0 1 0 0-10 5 5 0 0 0 0 10Zm4-8a5 5 0 1 1 0 6',
}

export function Icon({ name, size = 20 }: { name: keyof typeof paths; size?: number }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
      <path d={paths[name]} />
    </svg>
  )
}
