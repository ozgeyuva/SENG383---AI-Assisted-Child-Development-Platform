const paths = {
  home: 'M3 10l9-7 9 7v11H3zM9 21v-7h6v7',
  calendar: 'M4 5h16v16H4zM8 3v4m8-4v4M4 10h16',
  tasks: 'M4 4h16v16H4zM8 12l3 3 6-7',
  file: 'M5 3h9l5 5v13H5zM14 3v6h5M9 13h6m-6 4h6',
  chart: 'M4 20V9h4v11m2 0V4h4v16m2 0V7h4v13',
  book: 'M12 5c-4-3-8-1-9 0v15c3-2 6-2 9 0 3-2 6-2 9 0V5c-3-2-6-2-9 0zm0 0v15',
  star: 'M12 3l3 6 6 1-4 5 1 6-6-3-6 3 1-6-4-5 6-1z',
  message: 'M4 4h16v13H9l-5 4z',
  people:
    'M3 21v-3a6 6 0 0 1 12 0v3m2-9a6 6 0 0 1 4 6v3M9 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8m8 0a4 4 0 0 1 0 8',
  plus: 'M12 4v16M4 12h16',
  search: 'M21 21l-5-5M10 3a7 7 0 1 0 0 14 7 7 0 0 0 0-14',
  bell: 'M5 17h14l-2-3V9a5 5 0 0 0-10 0v5zm5 3h4',
  check: 'M5 12l4 4L19 6',
  leaf: 'M20 4C9 2 3 8 5 15c2 7 14 3 15-11ZM5 20l10-11',
  heart: 'M12 21l-9-9C-2 5 7 0 12 7c5-7 14-2 9 5z',
}

export default function TaskIcon({ name, size = 20 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[name] || paths.tasks} />
    </svg>
  )
}
