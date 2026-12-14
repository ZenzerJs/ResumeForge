import { useId } from "react";
import styles from "./workspace-art.module.css";

export function DraftIllustration({ scanning }: { scanning: boolean }) {
  const id = useId();
  return (
    <svg
      className={styles.draft}
      data-scanning={scanning}
      aria-hidden="true"
      viewBox="0 0 104 84"
      fill="none"
    >
      <defs>
        <linearGradient id={id} x2="1" y2=".2">
          <stop stopColor="#ff8b3d" />
          <stop offset=".24" stopColor="#f7bd3f" />
          <stop offset=".4" stopColor="#ffe5a0" />
          <stop offset=".6" stopColor="#f7bd3f" />
          <stop offset="1" stopColor="#ff8b3d" />
        </linearGradient>
      </defs>
      <g transform="rotate(9 47 41)">
        <rect x="22" y="9" width="56" height="65" rx="4" fill="#ff8b3d" />
        <rect x="22" y="6" width="56" height="65" rx="4" fill="#f7bd3f" />
      </g>
      <g transform="rotate(-7 42 42)">
        <rect x="13" y="11" width="56" height="66" rx="4" fill="#d0c5b9" />
        <rect x="13" y="8" width="56" height="66" rx="4" fill="#fff" />
        <path d="M23 22h23" stroke="#1c1e20" strokeWidth="5" />
        <path d="M23 33h36M23 40h28M23 47h33" stroke="#9e9287" strokeWidth="2.5" />
        <path d="M23 57h34" stroke="#f7bd3f" strokeWidth="5" className={styles.ink} />
      </g>
      <g className={styles.pencil}>
        <g transform="translate(43 57) rotate(39)">
          <path d="M3 3-4-11V-50H10V-11Z" fill="#2a1c00" opacity=".16" />
          <path d="M-7-48v-8a3 3 0 0 1 3-3h8a3 3 0 0 1 3 3v8Z" fill="#ff8a80" />
          <path d="M-7-52H7v9H-7z" fill="#3a322f" />
          <path d="M-7-50H7M-7-46H7" stroke="#d0c5b9" strokeWidth="1.5" />
          <path d="M-7-43H7v30L0 0l-7-13Z" fill="#ffe5be" />
          <path d="M-7-43H7v31l-4-2-3 2-3-2-4 2Z" fill={`url(#${id})`} />
          <path d="M-3-5H3L0 1Z" fill="#1c1e20" />
        </g>
      </g>
    </svg>
  );
}

export function PracticeCards({ targeted }: { targeted: boolean }) {
  return (
    <svg className={styles.cards} data-targeted={targeted} viewBox="0 0 172 106" fill="none" aria-hidden="true">
      <g className={styles.backCard}>
        <rect x="25" y="22" width="96" height="66" rx="7" fill="#ff8b3d" />
        <path d="M36 36h34m-34 8h24" stroke="#2a1c00" strokeWidth="3" />
      </g>
      <g className={styles.middleCard}>
        <rect x="38" y="16" width="96" height="66" rx="7" fill="#f7bd3f" />
        <path d="M49 28h40" stroke="#2a1c00" strokeWidth="3" />
      </g>
      <g transform="rotate(9 97 57)">
        <rect x="49" y="28" width="96" height="66" rx="7" fill="#d0c5b9" />
        <rect x="49" y="25" width="96" height="66" rx="7" fill="#fff" />
        <path d="M84 48 73 58l11 10m26-20 11 10-11 10" stroke="#1c1e20" strokeWidth="5" strokeLinejoin="round" />
        <path d="m101 42-9 32" stroke="#ff8b3d" strokeWidth="5" />
        <path d="M126 35h10" stroke="#d0c5b9" strokeWidth="3" />
      </g>
    </svg>
  );
}

export function ProviderKey({ testing, verified }: { testing: boolean; verified: boolean }) {
  const id = useId();
  const outline = "M50 25a23 23 0 1 0 0 18h25v-7h8v7h10v-7h8v7h7l9-9-9-9Z M23 27a7 7 0 1 0 0 14 7 7 0 1 0 0-14Z";
  return (
    <svg className={styles.key} viewBox="0 -9 126 88" fill="none" aria-hidden="true" data-testing={testing}>
      <defs>
        <linearGradient id={id} x2=".45" y2="1">
          <stop stopColor="#fff0bc" />
          <stop offset=".45" stopColor="#f7bd3f" />
          <stop offset=".63" stopColor="#ffda78" />
          <stop offset="1" stopColor="#f7bd3f" />
        </linearGradient>
      </defs>
      <g className={styles.blade} fillRule="evenodd">
        <path d={outline} transform="translate(0 4)" fill="#ff8b3d" />
        <path d={outline} fill={`url(#${id})`} />
        <path d="M51 30h56" stroke="#ff8b3d" strokeWidth="3" strokeLinecap="round" />
        <path d="M51 32h56" stroke="#fff0bc" strokeLinecap="round" />
        <circle cx="23" cy="34" r="8" stroke="#ff8b3d" strokeWidth="2" />
      </g>
      {verified && !testing && (
        <g>
          <circle cx="94" cy="29" r="13" fill="#dbeafe" />
          <path d="m88 29 4 4 8-9" stroke="#1d4ed8" strokeWidth="3" strokeLinejoin="round" />
        </g>
      )}
    </svg>
  );
}

export function DiscoveryCompass({ loading }: { loading: boolean }) {
  const id = useId();
  return (
    <svg className={styles.compass} data-loading={loading} viewBox="0 0 64 66" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id={id} x2=".65" y2="1">
          <stop stopColor="#ffe5a0" />
          <stop offset=".56" stopColor="#f7bd3f" />
          <stop offset="1" stopColor="#ff8b3d" />
        </linearGradient>
      </defs>
      <circle cx="32" cy="35" r="30" fill="#ff8b3d" />
      <circle cx="32" cy="32" r="30" fill={`url(#${id})`} />
      <circle cx="32" cy="32" r="25" fill="#272120" />
      <path d="M32 10v5m0 34v5M10 32h5m34 0h5" stroke="#f7bd3f" strokeWidth="2.5" />
      <path d="m16 16 3 3m26 26 3 3M16 48l3-3m26-26 3-3" stroke="#d0c5b9" strokeWidth="1.5" />
      <g className={styles.needle}>
        <path d="M32 10 25 32l7 22 7-22Z" fill="#f4eee7" />
        <path d="M32 10 25 32h14Z" fill="#ff8b3d" />
        <path d="M32 10 25 32h7Z" fill="#f7bd3f" />
        <path d="M32 54V32h7Z" fill="#d0c5b9" />
        <circle cx="32" cy="32" r="3.5" fill="#1c1e20" stroke="#fff" />
      </g>
    </svg>
  );
}
