import './Icon.css';

const paths = {
  "home": [
    "M3 10 12 3 21 10V18Q21 21 18 21H6L3 18ZM9 21V15H15V21",
    "M11 6.8H13V9H15.2V11H13V13H11V11H8.8V9H11Z"
  ],
  "stethoscope": [
    "M4 4V8C4 15 14 15 14 8V4M9 13V16C9 23 19 23 19 16V14",
    "M3 2H7V6H3ZM11 2H15V6H11ZM19 7a3.5 3.5 0 1 1 0 7 3.5 3.5 0 1 1 0-7",
    "M19 10.5h.01"
  ],
  "calendar": [
    "M3 6H21V18Q21 21 18 21H6L3 18ZM3 10H21M7 3V7M17 3V7",
    "M6 13H9V16H6ZM11 13H14V16H11ZM16 13H19V16H16Z"
  ],
  "calendar-plus": [
    "M11 21H6L3 18V6H21V11M3 10H21M7 3V7M17 3V7",
    "M16 12H19V15.5H22.5V18.5H19V22H16V18.5H12.5V15.5H16Z"
  ],
  "medical-record": [
    "M3 6Q3 3 6 3H17L21 7V21H6Q3 21 3 18ZM7 3V21M3 17H7",
    "M12.5 7.5H15.5V10.5H18.5V13.5H15.5V16.5H12.5V13.5H9.5V10.5H12.5Z"
  ],
  "file-text": [
    "M19 10V7L15 3H5V18L8 21H12M14 3V8H19M9 11H13",
    "",
    "M11 16H22M18 12L22 16 18 20"
  ],
  "clipboard": [
    "M7 5H4V18L7 21H20V5H17M9 11H15M9 15H13",
    "M8 3H16V7H8Z"
  ],
  "clock": [
    "M12 3A9 9 0 1 1 3 12M12 7V12L16 14",
    "M2 5H8V7H2ZM4 9H8V11H4Z"
  ],
  "users": [
    "M12 7.5a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM2 20V18C2 12 15 12 15 18V20Z",
    "",
    "M15 4C20 4 20 11 15 11M17 14Q22 15 22 20H19"
  ],
  "user": [
    "M16.5 7A4.5 4.5 0 1 1 7.5 7 4.5 4.5 0 1 1 16.5 7M4 21V19Q4 14 10 14H14Q20 14 20 19V21Z",
    "M9 14H15L12 18Z"
  ],
  "folder": [
    "M2.5 5H10L12.5 8H21V17Q21 20 18 20H6L2.5 16.5ZM3 10H21",
    "M12 13H18V16H12Z"
  ],
  "chart": [
    "M3 4V17L6 20H22M8 15V11M13 15V8M18 15V5",
    "M17 3H21V7H17Z"
  ],
  "settings": [
    "M3 7H8M13 7H21M3 17H12M17 17H21M8 4H13V10H8Z",
    "M11 13.5H18V20.5H11Z"
  ],
  "history": [
    "M4 8A9 9 0 1 1 3 15M3 3V9H9",
    "",
    "M12 7V12L16 15"
  ],
  "bell": [
    "M3 17L5.5 14V10Q5.5 4 12 4Q18.5 4 18.5 10V14L21 17ZM12 2V4",
    "M9 19H15Q15 22 12 22Q9 22 9 19Z"
  ],
  "calendar-cancel": [
    "M11 21H6L3 18V6H21V11M3 10H21M7 3V7M17 3V7",
    "",
    "M14 14L21 21M21 14L14 21"
  ],
  "discard-draft": [
    "M10 21H7L4 18V3H15L20 8V10M14 3V9H20M8 12H11",
    "",
    "M14 14L21 21M21 14L14 21"
  ],
  "no-show": [
    "M14 7.5a4.5 4.5 0 1 1-9 0 4.5 4.5 0 1 1 9 0ZM11 14H9Q3 14 3 19V21H10",
    "",
    "M14 14L21 21M21 14L14 21"
  ],
  "cancel-order": [
    "M7 5H4V18L7 21H10M17 5H20V10M8 3H16V7H8ZM8 11H12",
    "",
    "M14 14L21 21M21 14L14 21"
  ],
  "leave-queue": [
    "M4 5H20M4 11H13M4 17H9",
    "",
    "M14 14L21 21M21 14L14 21"
  ],
  "trash": [
    "M3 6H21M5 6L6 18L9 21H18L19 6M9 6V3H15V6",
    "",
    "M10 10V17M14 10V17"
  ],
  "clear-archive": [
    "M4 9H20V5H4ZM5 9V17L8 20H11M19 9V11M9 12H12",
    "",
    "M14 14L21 21M21 14L14 21"
  ],
  "lock": [
    "M4 10H20V21H7L4 18ZM7 10V7C7 1 17 1 17 7V10",
    "M10 15a2 2 0 1 1 3 1.73V19H11V16.73A2 2 0 0 1 10 15"
  ],
  "unlock": [
    "M4 10H20V21H7L4 18ZM7 10V7C7 1 17 1 17 7",
    "M10 15a2 2 0 1 1 3 1.73V19H11V16.73A2 2 0 0 1 10 15"
  ],
  "mail": [
    "M2.5 5H21.5V17Q21.5 19 19.5 19H6L2.5 15.5ZM3 6L12 13L21 6",
    "M9 11L12 13L15 11L12 15Z"
  ],
  "eye": [
    "M2 12Q12 -2 22 12Q12 26 2 12Z",
    "M15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0"
  ],
  "eye-off": [
    "M2 12Q4 9 6 8M10 5.5Q16 4 22 12Q21 14 19 16M2 12Q8 21 15 18M10 10Q8 16 14 14",
    "",
    "M3 3L21 21"
  ],
  "logout": [
    "M12 4H4V17L7 20H12",
    "",
    "M10 12H22M18 8L22 12L18 16"
  ],
  "search": [
    "M17.5 10a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0",
    "",
    "M16 16L21 21"
  ],
  "menu": [
    "M3 6H21M3 12H21M3 18H15"
  ],
  "plus": [
    "M4 12H20M12 4V20"
  ],
  "close": [
    "M5 5L19 19M19 5L5 19"
  ],
  "check": [
    "M20.5 11A9 9 0 1 1 15 3.6",
    "",
    "M8 11L12 15L21 5"
  ],
  "alert": [
    "M4 5Q4 3 6 3H18Q20 3 20 5V21H8L4 17ZM12 7V12",
    "M10.6 15H13.4V17.8H10.6Z"
  ],
  "info": [
    "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M11 11H12V17",
    "M10.5 6.5H13.5V9.5H10.5Z"
  ],
  "chevron-right": [
    "M9 5L16 12L9 19"
  ],
  "chevron-down": [
    "M5 9L12 16L19 9"
  ],
  "chevron-up": [
    "M5 15L12 8L19 15"
  ],
  "arrow-right": [
    "M3 12H21M14 5L21 12L14 19"
  ],
  "arrow-left": [
    "M21 12H3M10 5L3 12L10 19"
  ],
  "arrow-up": [
    "M12 21V3M5 10L12 3L19 10"
  ],
  "arrow-down": [
    "M12 3V21M5 14L12 21L19 14"
  ]
};

export default function Icon({ name, size = 18, className = '', strokeWidth = 1.8 }) {
  const [outline, fill, accent] = paths[name] || paths.info;
  return (
    <svg className={`icon clinic-icon ${className}`.trim()} data-icon={name}
      width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={outline} />
      {fill && <path d={fill} fill="var(--detail)" stroke="none" />}
      {accent && <path d={accent} stroke="var(--detail)" strokeWidth={strokeWidth + 0.4} />}
    </svg>
  );
}
