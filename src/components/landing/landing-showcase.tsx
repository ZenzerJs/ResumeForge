"use client";
import React, { useEffect, useRef } from "react";
import Link from "next/link";
import "./showcase.css";
const WORKSPACE_LINKS = [
  {
    href: "/editor",
    label: "Edit your resume",
    description:
      "Update your master resume, preview the page, and export a PDF.",
  },
  {
    href: "/library",
    label: "Save work you can verify",
    description: "Keep a record of what you built, used, and achieved.",
  },
  {
    href: "/tailor",
    label: "Tailor for a role",
    description:
      "See where your experience fits and review each suggested edit.",
  },
  {
    href: "/tracker",
    label: "Track applications",
    description:
      "Keep saved roles, interviews, and application status in one place.",
  },
  {
    href: "/settings",
    label: "Set up an AI provider",
    description: "Choose a provider and test your connection.",
  },
  {
    href: "/practice",
    label: "Practice for interviews",
    description: "Work through coding and behavioral questions.",
  },
];
const topics = [
  [
    "Accuracy",
    "Each suggested edit links back to your experience. If a job asks for something your resume doesn’t support, ResumeForge flags the gap.",
  ],
  [
    "Cost",
    "Preview your resume, check a match and export a PDF for free. AI edits use your own API key, so your provider may charge for those requests.",
  ],
  [
    "Quality",
    "Typst typesets your resume in your browser. The preview and exported PDF use the same layout, with text that stays sharp as you zoom in.",
  ],
  [
    "Scoring",
    "Core skills count for 50% of your match. Experience adds 20%, tools add 15%, and evidence for your claims makes up the final 15%.",
  ],
  [
    "Privacy",
    "Guest drafts stay in this browser. Sign in to save resumes to your account. AI requests send the relevant content to your chosen provider.",
  ],
];

function CopperContours() {
  return (
    <svg
      aria-hidden="true"
      className="contours"
      viewBox="0 0 1600 900"
      preserveAspectRatio="none"
      fill="none"
      stroke="currentColor"
    >
      {Array.from({ length: 35 }, (_, i) => (
        <path
          key={i}
          strokeWidth={i % 9 === 0 ? 1.3 : 0.7}
          d={`M-40 ${550 + i * 13}
              C420 ${1210 - i * 7} 700 ${360 + i * 19} 1020 ${742 - i * 9}
              S1440 ${65 + i * 12} 1680 ${325 - i * 9}
              M${730 + i * 19} -30
              C${1020 + i * 12} ${410 - i * 11} 1320 ${-180 + i * 10} 1660 ${145 + i * 11}`}
        />
      ))}
    </svg>
  );
}

const X = [1580, 1633, 1683, 1730, 1780],
  Y = [530, 723, 920, 1115, 1315];
export function LandingShowcase({
  demoMode,
  badge,
  children,
}: {
  demoMode: boolean;
  badge: React.ReactNode;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let cancelled = false;
    let cleanup: (() => void) | undefined;
    void import("./showcase-motion").then(({ mountShowcase }) => {
      if (cancelled) return;
      cleanup = mountShowcase(el, demoMode, X, Y);
    });
    return () => {
      cancelled = true;
      cleanup?.();
    };
  }, [demoMode]);
  return (
    <div ref={ref} className="rfShowcase">
      <div className="studio">
        <CopperContours />
        <article>
          <div className="heroCopy">
            {badge}
            <h1>
              Tailor your <br />
              resume.{" "}
              <em>
                Keep every <br />
                claim true.
              </em>
            </h1>
            <p>
              Review each suggested edit alongside its source.{" "}
              <strong>Your master resume stays untouched.</strong>
            </p>
            {children}
          </div>
          <div className="artwork">
            <svg
              xmlns="http://www.w3.org/2000/svg"
              id="art"
              viewBox="0 0 2048 2048"
              role="img"
              aria-label="Ivory résumé sheets with a copper clip and translucent annotation surrounded by copper threads"
            >
              <defs>
                <clipPath id="trim">
                  <rect x="154" y="180" width="1740" height="1710" />
                </clipPath>
                <filter
                  id="heroCast"
                  filterUnits="userSpaceOnUse"
                  x="820"
                  y="540"
                  width="1130"
                  height="1310"
                  colorInterpolationFilters="sRGB"
                >
                  <feGaussianBlur stdDeviation="8" />
                  <feOffset dx="-14" dy="26" />
                </filter>
                <clipPath id="near">
                  <path d="M0 1560L2048 536V2048H0Z" />
                </clipPath>
                <linearGradient
                  id="bronze"
                  gradientUnits="userSpaceOnUse"
                  x1="220"
                  y1="180"
                  x2="1780"
                  y2="1820"
                >
                  <stop stopColor="#a85224" />
                  <stop offset=".18" stopColor="#ffc884" />
                  <stop offset=".35" stopColor="#a94c20" />
                  <stop offset=".49" stopColor="#ffac57" />
                  <stop offset=".64" stopColor="#c36025" />
                  <stop offset=".82" stopColor="#ffb65b" />
                  <stop offset="1" stopColor="#9e411b" />
                </linearGradient>
                <linearGradient
                  id="heroReflection"
                  gradientUnits="userSpaceOnUse"
                  x1="630"
                  y1="1024"
                  x2="1418"
                  y2="1024"
                >
                  <stop stopColor="#fff4c3" stopOpacity="0" />
                  <stop offset=".34" stopColor="#ffcf78" stopOpacity=".34" />
                  <stop offset=".5" stopColor="#fff4c3" stopOpacity=".93" />
                  <stop offset=".66" stopColor="#ffcf78" stopOpacity=".34" />
                  <stop offset="1" stopColor="#fff4c3" stopOpacity="0" />
                </linearGradient>
              </defs>
              <g id="strand" stroke="url(#bronze)" fill="none">
                <g id="wirePaths">
                  <path strokeWidth="3.40" />
                  <path strokeWidth="3.57" />
                  <path strokeWidth="3.72" />
                  <path strokeWidth="3.86" />
                  <path strokeWidth="3.96" />
                  <path strokeWidth="4.03" />
                  <path strokeWidth="4.05" />
                  <path strokeWidth="4.03" />
                  <path strokeWidth="3.96" />
                  <path strokeWidth="3.86" />
                  <path strokeWidth="3.72" />
                  <path strokeWidth="3.57" />
                  <path strokeWidth="3.40" />
                </g>
                <use
                  href="#wirePaths"
                  style={{ stroke: "url(#heroReflection)" }}
                />
              </g>
              <g id="layer-2-document-3-back-left" className="part p1">
                <image
                  clipPath="url(#trim)"
                  id="im1"
                  width="2048"
                  height="2048"
                  href="/landing/hero-1.webp"
                />
              </g>
              <g id="layer-3-document-2-bottom-right" className="part p2">
                <image
                  clipPath="url(#trim)"
                  id="im2"
                  width="2048"
                  height="2048"
                  href="/landing/hero-2.webp"
                />
              </g>
              <g id="layer-4-document-1-front-center" className="part p3">
                <image
                  clipPath="url(#trim)"
                  id="im3"
                  width="2048"
                  height="2048"
                  href="/landing/hero-3.webp"
                />
              </g>
              <g id="layer-5-paperclip" className="part p4">
                <image
                  clipPath="url(#trim)"
                  id="im4"
                  width="2048"
                  height="2048"
                  href="/landing/hero-4.webp"
                />
              </g>
              <g id="layer-6-annotation-sheet" className="part p5">
                <image
                  clipPath="url(#trim)"
                  id="im5"
                  width="2048"
                  height="2048"
                  href="/landing/hero-5.webp"
                />
              </g>
              <g filter="url(#heroCast)" opacity=".47">
                <use
                  href="#wirePaths"
                  clipPath="url(#near)"
                  fill="none"
                  stroke="#3a1809"
                />
              </g>
              <use href="#strand" clipPath="url(#near)" />
            </svg>
            <div className="artControls">
              <button type="button" id="accept" aria-pressed="false">
                Separate layers
              </button>
              <button type="button" id="pause">
                Pause motion
              </button>
            </div>
          </div>
        </article>
      </div>
      <div
        id="tools"
        data-testid="capability-grid-section"
        role="region"
        aria-labelledby="tools-title"
      >
        <div className="inside">
          <div className="intro">
            <h2 id="tools-title">
              Workspace <em>tools</em>
            </h2>
            <svg id="folder" aria-hidden="true" viewBox="40 0 2000 1940">
              <defs>
                <image
                  id="asset0"
                  width="2048"
                  height="2048"
                  data-src="/landing/folder-6.webp"
                />
                <image
                  id="asset1"
                  width="2048"
                  height="2048"
                  data-src="/landing/folder-7.webp"
                />
                <image
                  id="asset2"
                  width="2048"
                  height="2048"
                  data-src="/landing/folder-8.webp"
                />
                <image
                  id="asset3"
                  width="2048"
                  height="2048"
                  data-src="/landing/folder-9.webp"
                />
                <image
                  id="asset4"
                  width="2048"
                  height="2048"
                  data-src="/landing/folder-10.webp"
                />
                <image
                  id="asset5"
                  width="2048"
                  height="2048"
                  data-src="/landing/folder-11.webp"
                />
                <image
                  id="asset6"
                  width="2048"
                  height="2048"
                  data-src="/landing/folder-12.webp"
                />
                <clipPath id="pocket">
                  <path d="M50 -100H1850L1670 1450 420 1735Z" />
                </clipPath>
                <filter id="desk" x="-50%" y="-200%" width="200%" height="500%">
                  <feGaussianBlur stdDeviation="47" />
                </filter>
                <linearGradient id="insideShade" x2=".12" y2="1">
                  <stop stopColor="#682909" stopOpacity="0" />
                  <stop offset="1" stopColor="#542005" stopOpacity=".72" />
                </linearGradient>
                <clipPath id="rearShape">
                  <use href="#rearOutline" />
                </clipPath>
                <path
                  id="rearOutline"
                  d="M219 514L1504 378L1697 1485L397 1779Z"
                />
                <g id="pageA">
                  <use
                    href="#asset1"
                    transform="matrix(1.28 .02 -.19 .91 -145 140)"
                  />
                </g>
                <g id="pageB">
                  <use
                    href="#asset2"
                    transform="matrix(.91 -.03 .005 .81 82 414)"
                  />
                </g>
                <g id="pageC">
                  <use
                    href="#asset3"
                    transform="matrix(1.08 -.045 -.04 .92 -14 383)"
                  />
                </g>
              </defs>
              <ellipse
                cx="1035"
                cy="1670"
                rx="672"
                ry="57"
                transform="rotate(-12.7 1035 1670)"
                fill="#693110"
                opacity=".34"
                filter="url(#desk)"
              />
              <use href="#asset0" />
              <use href="#rearOutline" fill="url(#insideShade)" />
              <g clipPath="url(#pocket)">
                <g
                  className="leaf"
                  style={
                    {
                      "--delay": "65ms",
                      "--x": "-45px",
                      "--y": "-145px",
                      "--angle": "-4deg",
                      filter: "drop-shadow(-18px 10px 22px #44190366)",
                    } as React.CSSProperties
                  }
                >
                  <use href="#pageA" />
                </g>
                <g
                  className="leaf"
                  style={
                    {
                      "--delay": "110ms",
                      "--x": "12px",
                      "--y": "-201px",
                      "--angle": "1deg",
                      filter: "drop-shadow(-12px 8px 16px #58260045)",
                    } as React.CSSProperties
                  }
                >
                  <use href="#pageB" />
                </g>
                <g
                  className="leaf"
                  id="picked"
                  style={
                    {
                      "--delay": "155ms",
                      "--x": "28px",
                      "--y": "-304px",
                      "--angle": "2deg",
                      filter: "drop-shadow(-14px 12px 21px #46170247)",
                    } as React.CSSProperties
                  }
                >
                  <use href="#pageC" />
                  <g
                    className="slip"
                    transform="matrix(1.08 -.045 -.04 .92 -14 383)"
                  >
                    <path
                      d="M490 452l130 -12"
                      stroke="#ffbc36"
                      strokeWidth="29"
                      opacity=".68"
                      style={{ mixBlendMode: "multiply" }}
                    />
                  </g>
                  <g
                    className="slip"
                    transform="matrix(1.08 -.045 -.04 .92 -14 383)"
                  >
                    <path
                      d="M770 425l146 -14"
                      stroke="#ffbc36"
                      strokeWidth="29"
                      opacity=".68"
                      style={{ mixBlendMode: "multiply" }}
                    />
                  </g>
                  <g
                    className="slip"
                    transform="matrix(1.08 -.045 -.04 .92 -14 383)"
                  >
                    <path
                      d="M776 461l396 -36"
                      stroke="#ffbc36"
                      strokeWidth="29"
                      opacity=".68"
                      style={{ mixBlendMode: "multiply" }}
                    />
                  </g>
                  <g
                    className="slip"
                    transform="matrix(1.08 -.045 -.04 .92 -14 383)"
                  >
                    <path
                      d="M499 533l155 -14"
                      stroke="#ffbc36"
                      strokeWidth="29"
                      opacity=".68"
                      style={{ mixBlendMode: "multiply" }}
                    />
                  </g>
                  <g
                    className="slip"
                    transform="matrix(1.08 -.045 -.04 .92 -14 383)"
                  >
                    <path
                      d="M1252 435l178 -16"
                      stroke="#ffbc36"
                      strokeWidth="29"
                      opacity=".68"
                      style={{ mixBlendMode: "multiply" }}
                    />
                  </g>
                  <g
                    className="slip"
                    transform="matrix(1.08 -.045 -.04 .92 -14 383)"
                  >
                    <path
                      d="M779 506l272 -25"
                      stroke="#ffbc36"
                      strokeWidth="29"
                      opacity=".68"
                      style={{ mixBlendMode: "multiply" }}
                    />
                  </g>
                </g>
              </g>
              <g id="hinge">
                <use
                  href="#asset4"
                  style={{ filter: "drop-shadow(-20px -18px 29px #68270642)" }}
                />
                <use
                  href="#asset5"
                  transform="translate(568 508) skewX(16) translate(-760 -802)"
                  style={{ filter: "drop-shadow(-9px 11px 7px #53170388)" }}
                />
                <g transform="translate(971 1081) skewX(19) translate(-1176 -1192)">
                  <use
                    href="#asset6"
                    style={{ filter: "drop-shadow(-6px 8px 5px #67200065)" }}
                  />
                  <text
                    id="number"
                    transform="translate(1176 1192) rotate(-10) skewX(-15)"
                    y="46"
                    fontFamily="var(--font-hanken)"
                    fontWeight="700"
                    fontSize="137"
                    textAnchor="middle"
                    fill="#603619"
                  >
                    RF
                  </text>
                </g>
              </g>
            </svg>
          </div>
          <div>
            <button
              type="button"
              className="entry"
              aria-expanded="true"
              aria-controls="desc0"
              data-i="0"
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M5 2h9l5 5v15H5z M14 2v6h5 M9 12h6 M9 16h5" />
              </svg>
              <span>Resume editor</span>
              <i aria-hidden="true"></i>
            </button>
            <small id="desc0">
              <span>
                {WORKSPACE_LINKS[0].description}{" "}
                <Link href={WORKSPACE_LINKS[0].href}>
                  {WORKSPACE_LINKS[0].label} →
                </Link>
              </span>
            </small>
            <button
              type="button"
              className="entry"
              aria-expanded="false"
              aria-controls="desc1"
              data-i="1"
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M3 6h18v15H3z M6 3h12 M8 13l3 3 6-6" />
              </svg>
              <span>Evidence Bank</span>
              <i aria-hidden="true"></i>
            </button>
            <small id="desc1">
              <span>
                {WORKSPACE_LINKS[1].description}{" "}
                <Link href={WORKSPACE_LINKS[1].href}>
                  {WORKSPACE_LINKS[1].label} →
                </Link>
              </span>
            </small>
            <button
              type="button"
              className="entry"
              aria-expanded="false"
              aria-controls="desc2"
              data-i="2"
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M3 8h18 M3 16h18 M8 5v6 M16 13v6" />
              </svg>
              <span>Tailor</span>
              <i aria-hidden="true"></i>
            </button>
            <small id="desc2">
              <span>
                {WORKSPACE_LINKS[2].description}{" "}
                <Link href={WORKSPACE_LINKS[2].href}>
                  {WORKSPACE_LINKS[2].label} →
                </Link>
              </span>
            </small>
            <button
              type="button"
              className="entry"
              aria-expanded="false"
              aria-controls="desc3"
              data-i="3"
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M3 6h18v14H3z M9 6V3h6v3 M3 11q9 5 18 0 M12 12v3" />
              </svg>
              <span>Job tracker</span>
              <i aria-hidden="true"></i>
            </button>
            <small id="desc3">
              <span>
                {WORKSPACE_LINKS[3].description}{" "}
                <Link href={WORKSPACE_LINKS[3].href}>
                  {WORKSPACE_LINKS[3].label} →
                </Link>
              </span>
            </small>
            <button
              type="button"
              className="entry"
              aria-expanded="false"
              aria-controls="desc4"
              data-i="4"
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M8 3v5 M16 3v5 M5 8h14v3a7 7 0 01-14 0z M12 18v4" />
              </svg>
              <span>AI settings</span>
              <i aria-hidden="true"></i>
            </button>
            <small id="desc4">
              <span>
                {WORKSPACE_LINKS[4].description}{" "}
                <Link href={WORKSPACE_LINKS[4].href}>
                  {WORKSPACE_LINKS[4].label} →
                </Link>
              </span>
            </small>
            <button
              type="button"
              className="entry"
              aria-expanded="false"
              aria-controls="desc5"
              data-i="5"
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M3 4h18v13H10l-6 4v-4H3z M10 8l-3 3 3 3 M14 8l3 3-3 3" />
              </svg>
              <span>Interview practice</span>
              <i aria-hidden="true"></i>
            </button>
            <small id="desc5">
              <span>
                {WORKSPACE_LINKS[5].description}{" "}
                <Link href={WORKSPACE_LINKS[5].href}>
                  {WORKSPACE_LINKS[5].label} →
                </Link>
              </span>
            </small>
          </div>
        </div>
      </div>
      <section id="match" aria-labelledby="match-title">
        <div className="layout">
          <div>
            <h2 id="match-title">
              Try a resume <em>match score</em>
            </h2>
            <p>
              Choose a role to see which skills Alex’s sample resume covers and
              what’s missing.
            </p>
            <div role="group" aria-label="Sample jobs">
              <button type="button" className="role" aria-pressed="false">
                Backend SWE Intern
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.7"
                  aria-hidden="true"
                >
                  <path d="M2 12h19m-8-8 8 8-8 8" />
                </svg>
              </button>
              <button type="button" className="role" aria-pressed="false">
                New-Grad Frontend Engineer
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.7"
                  aria-hidden="true"
                >
                  <path d="M2 12h19m-8-8 8 8-8 8" />
                </svg>
              </button>
              <button type="button" className="role" aria-pressed="false">
                AI Platform Engineer
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.7"
                  aria-hidden="true"
                >
                  <path d="M2 12h19m-8-8 8 8-8 8" />
                </svg>
              </button>
            </div>
            <div className="evidence" aria-live="polite">
              <span className="sr-only" />
              <div>
                <b>Matched</b>
                <span />
              </div>
              <div>
                <b>Missing</b>
                <span />
              </div>
            </div>
            <details>
              <summary>Score breakdown</summary>
              <div className="metric">
                Core skills
                <i>
                  <u></u>
                </i>
                <b></b>
              </div>
              <div className="metric">
                Experience
                <i>
                  <u></u>
                </i>
                <b></b>
              </div>
              <div className="metric">
                Tools
                <i>
                  <u></u>
                </i>
                <b></b>
              </div>
              <div className="metric">
                Evidence coverage
                <i>
                  <u></u>
                </i>
                <b></b>
              </div>
            </details>
          </div>
          <div className="folio" style={{ position: "relative" }}>
            <button
              type="button"
              id="lensPause"
              style={{
                pointerEvents: "auto",
                position: "absolute",
                top: "0",
                right: "3%",
                width: "44px",
                padding: "0",
                borderRadius: "50%",
                background: "transparent",
                borderColor: "#846a58",
                zIndex: "2",
              }}
              aria-label="Pause motion"
            >
              <svg
                width="19"
                height="19"
                style={{ margin: "auto" }}
                viewBox="0 0 24 24"
                aria-hidden="true"
                fill="currentColor"
              >
                <path d="M6 5h4v14H6zM14 5h4v14h-4z" />
              </svg>
            </button>
            <svg viewBox="70 100 1950 1880" aria-hidden="true">
              <defs>
                <image
                  id="scan0"
                  width="2048"
                  height="2048"
                  data-src="/landing/match-13.webp"
                />
                <image
                  id="scan1"
                  width="2048"
                  height="2048"
                  data-src="/landing/match-14.webp"
                />
                <image
                  id="scan2"
                  width="2048"
                  height="2048"
                  data-src="/landing/match-15.webp"
                />
                <image
                  id="scan3"
                  width="2048"
                  height="2048"
                  data-src="/landing/match-16.webp"
                />
                <image
                  id="scan4"
                  width="2048"
                  height="2048"
                  data-src="/landing/match-17.webp"
                />
                <image
                  id="scan5"
                  width="2048"
                  height="2048"
                  data-src="/landing/match-18.webp"
                />
                <clipPath id="optics">
                  <ellipse rx="246" ry="235" />
                </clipPath>
                <radialGradient id="veil">
                  <stop stopColor="#fff5e0" />
                  <stop offset=".58" stopColor="#fff5e0" stopOpacity=".94" />
                  <stop offset="1" stopColor="#fff7e7" stopOpacity=".08" />
                </radialGradient>
                <clipPath id="wipe">
                  <rect id="amberWidth" width="610" height="130" y="-65" />
                </clipPath>
                <g id="printed">
                  <use href="#scan1" />
                  <g
                    id="stripe"
                    transform="translate(838 1000) rotate(-11)"
                    opacity=".82"
                    style={{ mixBlendMode: "multiply" }}
                  >
                    <g clipPath="url(#wipe)">
                      <use
                        href="#scan3"
                        transform="translate(278 0) scale(.35) rotate(11) translate(-1024 -1024)"
                      />
                    </g>
                  </g>
                </g>
              </defs>
              <use
                href="#scan0"
                transform="translate(-77 15) rotate(-12 1000 1024)"
                style={{
                  filter:
                    "brightness(.91) drop-shadow(5px 45px 48px #10040090)",
                }}
              />
              <use
                href="#printed"
                style={{ filter: "drop-shadow(-19px 34px 40px #3415037a)" }}
              />
              <use
                href="#scan2"
                style={{ filter: "drop-shadow(-5px 10px 6px #42140080)" }}
              />
              <g id="loupe">
                <g id="cast" opacity=".3" style={{ filter: "blur(22px)" }}>
                  <ellipse
                    rx="252"
                    ry="246"
                    fill="none"
                    stroke="#502506"
                    strokeWidth="42"
                  />
                  <path
                    d="M178 177L578 593"
                    stroke="#391a08"
                    strokeWidth="97"
                  />
                </g>
                <g clipPath="url(#optics)">
                  <use id="zoom" href="#printed" />
                  <g
                    id="readout"
                    textAnchor="middle"
                    fill="#40230d"
                    fontFamily="var(--font-hanken)"
                    fontWeight="700"
                  >
                    <ellipse rx="252" ry="243" fill="url(#veil)" />
                  </g>
                  <g id="reflection" opacity=".46">
                    <use
                      href="#scan5"
                      transform="scale(.355 .336) translate(-1024 -1024)"
                    />
                  </g>
                </g>
                <use id="handle" href="#scan4" x="-1273" y="-893" />
              </g>
              <g
                id="digits"
                fontFamily="var(--font-hanken)"
                fontWeight="700"
                textAnchor="middle"
                fill="#40230d"
                style={{ fontVariantNumeric: "tabular-nums" }}
              >
                <text id="pct" y="26" fontSize="160" letterSpacing="-9"></text>
                <text y="98" fontSize="39" letterSpacing="8">
                  MATCH
                </text>
              </g>
            </svg>
          </div>
        </div>
      </section>
      <div id="built" role="region" aria-labelledby="builtTitle">
        <div className="spread">
          <div className="book">
            <canvas
              width="2048"
              height="1664"
              aria-label="Open leather notebook with five indexed sections"
            ></canvas>
            {topics.map(([name], i) => (
              <button
                type="button"
                key={name}
                className="tabHit"
                aria-label={"Open " + name}
                title={name}
                style={{
                  left: (X[i] - 66) / 20.48 + "%",
                  top: (Y[i] - 284) / 16.64 + "%",
                }}
              />
            ))}
            <button type="button" id="bookPause" aria-label="Pause motion">
              <svg
                width="19"
                height="19"
                style={{ margin: "auto" }}
                viewBox="0 0 24 24"
                aria-hidden="true"
                fill="currentColor"
              >
                <path d="M6 5h4v14H6zM14 5h4v14h-4z" />
              </svg>
            </button>
          </div>
          <div>
            <h2 id="builtTitle">
              How we built
              <br />
              <em>ResumeForge</em>
            </h2>
            <div id="chapters">
              {topics.map(([name, copy], i) => (
                <div className="bookRow" key={name}>
                  <button
                    type="button"
                    aria-expanded={i === 0}
                    aria-controls={"chapter" + i}
                  >
                    <small aria-hidden="true">0{i + 1}</small>
                    {name}
                    <i aria-hidden="true" />
                  </button>
                  <div id={"chapter" + i}>
                    <p>
                      {demoMode && i === 4
                        ? "Demo drafts stay in this browser. AI requests send relevant content to your chosen provider."
                        : copy}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
