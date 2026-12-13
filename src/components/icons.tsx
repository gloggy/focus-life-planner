// Stroke icon set. All inherit currentColor and size from CSS/props.
interface P {
  size?: number;
  className?: string;
}

function svg(path: React.ReactNode, { size = 22, className }: P) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.9}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {path}
    </svg>
  );
}

export const IconHome = (p: P) =>
  svg(
    <>
      <path d="M3 10.5 12 3l9 7.5" />
      <path d="M5 9.5V20a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1V9.5" />
    </>,
    p,
  );

export const IconCalendar = (p: P) =>
  svg(
    <>
      <rect x="3" y="5" width="18" height="16" rx="3" />
      <path d="M3 10h18M8 3v4M16 3v4" />
    </>,
    p,
  );

export const IconCheck = (p: P) => svg(<path d="m5 13 4 4L19 7" />, p);

export const IconList = (p: P) =>
  svg(
    <>
      <path d="M9 6h11M9 12h11M9 18h11" />
      <path d="m3 6 1.2 1.2L6.5 4.8M3 12l1.2 1.2L6.5 10.8M3 18l1.2 1.2L6.5 16.8" />
    </>,
    p,
  );

export const IconGrid = (p: P) =>
  svg(
    <>
      <rect x="3" y="3" width="7.5" height="7.5" rx="2.2" />
      <rect x="13.5" y="3" width="7.5" height="7.5" rx="2.2" />
      <rect x="3" y="13.5" width="7.5" height="7.5" rx="2.2" />
      <rect x="13.5" y="13.5" width="7.5" height="7.5" rx="2.2" />
    </>,
    p,
  );

export const IconQuote = (p: P) =>
  svg(
    <>
      <path d="M10 7.5c-2.8.6-4.5 2.7-4.5 5.4V17h5v-5H7.8c0-1.6.8-2.7 2.2-3.1z" />
      <path d="M19.5 7.5c-2.8.6-4.5 2.7-4.5 5.4V17h5v-5h-2.7c0-1.6.8-2.7 2.2-3.1z" />
    </>,
    p,
  );

export const IconTarget = (p: P) =>
  svg(
    <>
      <circle cx="12" cy="12" r="8.5" />
      <circle cx="12" cy="12" r="4.5" />
      <circle cx="12" cy="12" r="1" fill="currentColor" />
    </>,
    p,
  );

export const IconFlame = (p: P) =>
  svg(
    <path d="M12 3s4.5 3.6 4.5 8.2c0 1.5-.6 2.6-1.5 3.3.2-1.6-.6-3-1.9-3.9.2 2.2-1 3.2-2 4.2-.8.8-1.3 1.6-1.3 2.7 0 1.9 1.7 3.5 4.2 3.5s4.5-1.9 4.5-4.6C18.5 10.8 14.6 6.4 12 3Z" />,
    p,
  );

export const IconSettings = (p: P) =>
  svg(
    <>
      <circle cx="12" cy="12" r="3.2" />
      <path d="M19.4 13.6a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5v.2a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H2.9a2 2 0 1 1 0-4H3a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9V9a1.7 1.7 0 0 0 1.5 1h.2a2 2 0 1 1 0 4H21a1.7 1.7 0 0 0-1.5 1Z" />
    </>,
    p,
  );

export const IconMenu = (p: P) => svg(<path d="M4 7h16M4 12h16M4 17h16" />, p);

export const IconPlus = (p: P) => svg(<path d="M12 5v14M5 12h14" />, p);

export const IconX = (p: P) => svg(<path d="M6 6l12 12M18 6L6 18" />, p);

export const IconChevronLeft = (p: P) => svg(<path d="m15 5-7 7 7 7" />, p);

export const IconChevronRight = (p: P) => svg(<path d="m9 5 7 7-7 7" />, p);

export const IconChevronDown = (p: P) => svg(<path d="m5 9 7 7 7-7" />, p);

export const IconBell = (p: P) =>
  svg(
    <>
      <path d="M18 9a6 6 0 1 0-12 0c0 4.5-1.5 6-1.5 6h15S18 13.5 18 9Z" />
      <path d="M10.3 19a2 2 0 0 0 3.4 0" />
    </>,
    p,
  );

export const IconClock = (p: P) =>
  svg(
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 1.8" />
    </>,
    p,
  );

export const IconPin = (p: P) =>
  svg(
    <>
      <path d="M12 21s6.5-5.6 6.5-10.2A6.5 6.5 0 0 0 5.5 10.8C5.5 15.4 12 21 12 21Z" />
      <circle cx="12" cy="10.5" r="2.4" />
    </>,
    p,
  );

export const IconTrash = (p: P) =>
  svg(
    <>
      <path d="M4 7h16M9 7V5.5A1.5 1.5 0 0 1 10.5 4h3A1.5 1.5 0 0 1 15 5.5V7" />
      <path d="M6.5 7 7.4 19a1.6 1.6 0 0 0 1.6 1.5h6a1.6 1.6 0 0 0 1.6-1.5L17.5 7" />
      <path d="M10.5 11v6M13.5 11v6" />
    </>,
    p,
  );

export const IconEdit = (p: P) =>
  svg(
    <>
      <path d="M4 20h4L19 9a2.1 2.1 0 0 0-3-3L5 17v3Z" />
      <path d="M14.5 6.5 17.5 9.5" />
    </>,
    p,
  );

export const IconSearch = (p: P) =>
  svg(
    <>
      <circle cx="11" cy="11" r="6.5" />
      <path d="m16 16 4.5 4.5" />
    </>,
    p,
  );

export const IconPlay = (p: P) => svg(<path d="M8 5.5v13l11-6.5-11-6.5Z" />, p);

export const IconStop = (p: P) =>
  svg(<rect x="6.5" y="6.5" width="11" height="11" rx="2.5" />, p);

export const IconStar = (p: P) =>
  svg(
    <path d="m12 4 2.4 5 5.6.8-4 3.9 1 5.5L12 16.5 7 19.2l1-5.5-4-3.9 5.6-.8L12 4Z" />,
    p,
  );

export const IconTrend = (p: P) =>
  svg(
    <>
      <path d="M4 16.5 9.5 11l3.5 3.5L20 7.5" />
      <path d="M15.5 7.5H20V12" />
    </>,
    p,
  );

export const IconShare = (p: P) =>
  svg(
    <>
      <path d="M12 15V4m0 0L8.5 7.5M12 4l3.5 3.5" />
      <path d="M5 13v5.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V13" />
    </>,
    p,
  );

export const IconRefresh = (p: P) =>
  svg(
    <>
      <path d="M20 11a8 8 0 1 0-.6 4" />
      <path d="M20 5v6h-6" />
    </>,
    p,
  );

export const IconDownload = (p: P) =>
  svg(
    <>
      <path d="M12 4v11m0 0-3.5-3.5M12 15l3.5-3.5" />
      <path d="M5 17v1.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V17" />
    </>,
    p,
  );

export const IconUpload = (p: P) =>
  svg(
    <>
      <path d="M12 20V9m0 0L8.5 12.5M12 9l3.5 3.5" />
      <path d="M5 7V5.5A1.5 1.5 0 0 1 6.5 4h11A1.5 1.5 0 0 1 19 5.5V7" />
    </>,
    p,
  );

export const IconSun = (p: P) =>
  svg(
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.2 5.2l1.4 1.4M17.4 17.4l1.4 1.4M18.8 5.2l-1.4 1.4M6.6 17.4l-1.4 1.4" />
    </>,
    p,
  );

export const IconMoon = (p: P) =>
  svg(<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z" />, p);

export const IconUsers = (p: P) =>
  svg(
    <>
      <circle cx="9" cy="8" r="3.2" />
      <path d="M3.5 19c.6-3 2.9-4.6 5.5-4.6S13.9 16 14.5 19" />
      <path d="M16 5.3a3.2 3.2 0 0 1 0 5.9M17.5 14.9c2 .6 3.3 2.1 3.7 4.1" />
    </>,
    p,
  );

export const IconNote = (p: P) =>
  svg(
    <>
      <path d="M6 3.5h8.5L19 8v12.5a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-16a1 1 0 0 1 1-1Z" />
      <path d="M14 3.5V8h4.5M8.5 13h7M8.5 16.5h4.5" />
    </>,
    p,
  );

export const IconGrip = (p: P) =>
  svg(
    <g fill="currentColor" stroke="none">
      <circle cx="9.2" cy="6.5" r="1.4" />
      <circle cx="14.8" cy="6.5" r="1.4" />
      <circle cx="9.2" cy="12" r="1.4" />
      <circle cx="14.8" cy="12" r="1.4" />
      <circle cx="9.2" cy="17.5" r="1.4" />
      <circle cx="14.8" cy="17.5" r="1.4" />
    </g>,
    p,
  );

export const IconRocket = (p: P) =>
  svg(
    <>
      <path d="M12 2.8c2.7 1.8 4.1 4.6 4.1 8.2 0 1.5-.3 2.9-.8 4H8.7c-.5-1.1-.8-2.5-.8-4 0-3.6 1.4-6.4 4.1-8.2Z" />
      <circle cx="12" cy="9.2" r="1.7" />
      <path d="M8.7 14.6c-1.5.9-2.4 2.3-2.7 4.3 1.8-.2 3.2-.7 4.2-1.7M15.3 14.6c1.5.9 2.4 2.3 2.7 4.3-1.8-.2-3.2-.7-4.2-1.7M12 17.4v3.4" />
    </>,
    p,
  );

export const IconBook = (p: P) =>
  svg(
    <>
      <path d="M4 5.5A1.5 1.5 0 0 1 5.5 4H10a2.5 2.5 0 0 1 2 1 2.5 2.5 0 0 1 2-1h4.5A1.5 1.5 0 0 1 20 5.5v11a1.5 1.5 0 0 1-1.5 1.5H14a2.5 2.5 0 0 0-2 1 2.5 2.5 0 0 0-2-1H5.5A1.5 1.5 0 0 1 4 16.5Z" />
      <path d="M12 6v12" />
    </>,
    p,
  );

export const IconWeight = (p: P) =>
  svg(
    <>
      <path d="M4 9h16l-1.5 10.5a1.5 1.5 0 0 1-1.5 1.3H7a1.5 1.5 0 0 1-1.5-1.3L4 9Z" />
      <path d="M9 9a3 3 0 0 1 6 0" />
    </>,
    p,
  );

// ---- note-category icons ----------------------------------------------------
export const IconBulb = (p: P) =>
  svg(<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10.5c.7.7 1 1.5 1 2.5h6c0-1 .3-1.8 1-2.5A6 6 0 0 0 12 3z" />, p);
export const IconChecklist = (p: P) =>
  svg(<path d="m4 7 2 2 3-3M4 15l2 2 3-3M13 8h7M13 16h7" />, p);
export const IconBriefcase = (p: P) =>
  svg(
    <>
      <rect x="3" y="7" width="18" height="13" rx="2" />
      <path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2M3 13h18" />
    </>,
    p,
  );
export const IconLock = (p: P) =>
  svg(
    <>
      <rect x="5" y="11" width="14" height="10" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </>,
    p,
  );
export const IconThought = (p: P) =>
  svg(
    <>
      <path d="M7 15a4 4 0 0 1-.6-7.96A5 5 0 0 1 16 6a4 4 0 0 1 1 7.9V14a3 3 0 0 1-3 3H8.5" />
      <circle cx="6" cy="19" r="1.3" />
      <circle cx="3.5" cy="21.5" r="0.8" />
    </>,
    p,
  );
export const IconCart = (p: P) =>
  svg(
    <>
      <path d="M3 4h2l2.4 11.2a1 1 0 0 0 1 .8h9.3a1 1 0 0 0 1-.8L20 8H6.2" />
      <circle cx="9.5" cy="20" r="1.3" />
      <circle cx="17" cy="20" r="1.3" />
    </>,
    p,
  );
export const IconPlane = (p: P) =>
  svg(<path d="M10.5 13.5 3 11l1.5-1.5 7.5 1L17 5.5a2.1 2.1 0 0 1 3 3l-5 5 1 7.5L14.5 22 12 14.5l-3 3v3L7.5 22 6 18l-4-1.5L3.5 15h3l3-3" />, p);
export const IconHeart = (p: P) =>
  svg(<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" />, p);
export const IconCoin = (p: P) =>
  svg(
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M14.5 9.2c-.5-.8-1.4-1.2-2.5-1.2-1.6 0-2.7.8-2.7 2s1.1 1.7 2.7 2 2.7.8 2.7 2-1.1 2-2.7 2c-1.2 0-2.1-.5-2.6-1.3M12 6.5V8M12 16v1.5" />
    </>,
    p,
  );
export const IconMusic = (p: P) =>
  svg(
    <>
      <path d="M9 18V5l11-2v13" />
      <circle cx="6.5" cy="18" r="2.5" />
      <circle cx="17.5" cy="16" r="2.5" />
    </>,
    p,
  );
export const IconChef = (p: P) =>
  svg(<path d="M7 21h10M7 17h10v4H7zM7 17V13A4 4 0 0 1 6 5.2a4.5 4.5 0 0 1 6-2.2 4.5 4.5 0 0 1 6 2.2A4 4 0 0 1 17 13v4" />, p);
export const IconGrad = (p: P) =>
  svg(<path d="M2 9.5 12 5l10 4.5-10 4.5zM6 11.3V16c0 1.7 2.7 3 6 3s6-1.3 6-3v-4.7M22 9.5V14" />, p);
export const IconFolder = (p: P) =>
  svg(<path d="M3 6.5A1.5 1.5 0 0 1 4.5 5H9l2 2.5h8.5A1.5 1.5 0 0 1 21 9v9.5a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5z" />, p);
export const IconNoteFile = (p: P) =>
  svg(
    <>
      <path d="M14 3H6.5A1.5 1.5 0 0 0 5 4.5v15A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5V8z" />
      <path d="M14 3v5h5M9 13h6M9 17h4" />
    </>,
    p,
  );
