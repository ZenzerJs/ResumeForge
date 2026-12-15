import { useId } from "react";
import styles from "./workspace-art.module.css";

export function WorkspaceArt({ scene, active = false, track = "all" }: {
  scene: "portfolio" | "report" | "wallet" | "notebook";
  active?: boolean;
  track?: string;
}) {
  const clip = useId();
  return (
    <svg aria-hidden="true" viewBox="0 0 2048 2048" className={styles.art}>
      <image href={`/studio/${scene}.webp`} width="2048" height="2048" />
      {scene === "portfolio" && [490, 690, 890].map((y, i) => (
        <g key={y} transform={`translate(${1540 - i * 10} ${y}) rotate(3)`}>
          <rect className={styles.tab} style={{ animationDelay: i * 90 + "ms" }}
            width="65" height="180" rx="18" fill={["#f5bd49", "#d57755", "#c46023"][i]} />
        </g>
      ))}
      {scene === "report" && (
        <g transform="translate(644 1396) rotate(-11)">
          {[200, 300, 365, 470, 590].map((height, i) => (
            <rect key={height} className={styles.bar} style={{ animationDelay: i * 65 + "ms" }}
              x={50 + 170 * i} y={-height} width="110" height={height}
              fill={["#f3bd49", "#df8f22", "#cc7351", "#a74c29", "#dd721f"][i]} />
          ))}
          <path className={styles.ink} pathLength="1" d="M105 -270 L275 -410 445 -380 615 -545 785 -660"
            fill="none" stroke="#934322" strokeWidth="13" strokeLinecap="round" strokeLinejoin="round" />
        </g>
      )}
      {scene === "wallet" && (
        <g className={active ? styles.lift : undefined}>
          <clipPath id={clip}>
            <path clipRule="evenodd" d="M630 700 C630 480 985 480 985 700 Q985 763 940 810 L965 854 979 853 1011 893 998 902 1160 1148 1179 1142 1206 1180 1190 1191 1345 1412 Q1323 1444 1287 1437 L1246 1385 1222 1403 1202 1377 1140 1428 1116 1396 1158 1364 1134 1333 1095 1361 1078 1338 1062 1349 1046 1325 1107 1289 1126 1312 1152 1296 1135 1269 1156 1253 1126 1220 1108 1230 1085 1196 1100 1182 951 930 936 937 905 901 910 889 874 853 C746 900 630 826 630 700 Z M701 700 C701 588 908 553 916 691 Q916 739 890 739 Q847 738 815 797 C764 809 701 762 701 700Z" />
          </clipPath>
          <image clipPath={`url(#${clip})`} href="/studio/key.webp" x="600" y="510" width="768" height="1024" />
        </g>
      )}
      {scene === "notebook" && (
        <g key={track}>
          <g transform="rotate(-11 1024 1024)" stroke="#72503a" strokeWidth="13" strokeLinecap="round" fill="none">
            <path pathLength="1" className={styles.ink} d={track === "system_design"
              ? "M455 765h175v135H455z M753 765h175v135H753z M630 830h123 M542 900v90h300v-90 M700 990v80 M610 1070h180v120H610z"
              : track === "oa_screening"
              ? "M618 792L487 917 618 1042 M800 792L928 917 800 1042 M755 739L663 1088"
              : "M700 765L560 950 459 1140 M560 950L640 1140 M700 765L835 950 905 1140 M835 950L775 1140"} />
            {(track === "algorithms" || track === "all") && [[700,765],[560,950],[835,950],[459,1140],[640,1140],[905,1140],[775,1140]].map(([x,y]) =>
              <circle key={x} cx={x} cy={y} r="41" fill="#f4eade" />)}
            <path pathLength="1" className={styles.ink} d="M490 1280h380 M490 1340h250 M1150 730h335 M1150 800h260 M1150 870h305 M1150 1030h320 M1150 1100h250 M1150 1170h295" />
            <path stroke="#edb03b" opacity=".7" strokeWidth="45" d="M1150 1280h210" />
            <path strokeWidth="10" d="M1150 1280h196" />
          </g>
          <clipPath id={clip}>
            <path d="M1459 1398L1470 1369 1492 1301 1484 1295 1641 903 1626 900 1703 703 1724 696 1739 692 1759 636 Q1773 629 1794 649 L1773 701 1778 714 1741 791 1534 1313 1521 1314 1475 1371 1462 1400Z" />
          </clipPath>
          <g className={styles.pen}>
            <image clipPath={`url(#${clip})`} href="/studio/pencil.webp" x="1440" y="620" width="384" height="800" />
          </g>
        </g>
      )}
    </svg>
  );
}
