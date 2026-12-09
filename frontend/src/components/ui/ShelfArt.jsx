import React from 'react';

/** The app's own picture: groceries standing on a shelf. `board` is the colour of the shelf itself. */
export function ShelfArt({ className = '', board = '#3b3a58' }) {
  return (
    <svg viewBox="0 0 232 74" className={className} aria-hidden="true">
      {/* milk */}
      <path d="M10 26 17 14h14l7 12v40H10z" fill="#f4f2ff" />
      <path d="M17 8h14v7H17z" fill="#b3a9fb" />
      <path d="M10 40c7-5 14 5 28 0v14H10z" fill="#7164ea" />
      {/* oil bottle */}
      <path d="M52 6h8v12c6 3 8 7 8 13v31a4 4 0 0 1-4 4H48a4 4 0 0 1-4-4V31c0-6 2-10 8-13z" fill="#f2b35d" />
      <path d="M51 3h10v7H51z" fill="#c9752a" />
      <path d="M44 38h24v14H44z" fill="#fff" opacity=".75" />
      {/* tin */}
      <rect x="75" y="36" width="26" height="30" rx="3" fill="#57b894" />
      <path d="M75 43h26M75 59h26" stroke="#fff" strokeWidth="2" opacity=".55" />
      <circle cx="88" cy="51" r="5" fill="#fff" opacity=".8" />
      {/* cereal box */}
      <rect x="107" y="12" width="32" height="54" rx="2" fill="#5546e0" />
      <path d="M107 50c10-8 20 4 32-5v21h-32z" fill="#9288f5" />
      <rect x="113" y="19" width="20" height="5" rx="2.5" fill="#fff" opacity=".9" />
      <rect x="113" y="27" width="12" height="4" rx="2" fill="#fff" opacity=".5" />
      {/* jar */}
      <rect x="147" y="28" width="22" height="7" rx="2" fill="#f4f2ff" />
      <rect x="145" y="34" width="26" height="32" rx="7" fill="#ee8aa5" />
      <rect x="145" y="43" width="26" height="12" fill="#fff" opacity=".7" />
      {/* crisps */}
      <path d="M178 21l3 3 3-3 3 3 3-3 3 3 3-3 3 3 3-3v45l-3-2-3 2-3-2-3 2-3-2-3 2-3-2-3 2z" fill="#f2b35d" />
      <circle cx="190" cy="43" r="8" fill="#e2603f" />
      {/* butter */}
      <rect x="207" y="50" width="20" height="16" rx="2" fill="#c9c3fb" />
      <path d="M207 58h20" stroke="#7164ea" strokeWidth="3" />
      <rect y="66" width="232" height="5" rx="2.5" fill={board} />
    </svg>
  );
}

export default ShelfArt;
