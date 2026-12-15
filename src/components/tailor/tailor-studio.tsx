import { useState, useEffect } from "react";

export function TailorArt({ scanning = false }: { scanning?: boolean }) {
  return (
    <div className="art" data-scanning={scanning ? "true" : undefined} aria-hidden="true">
      <svg viewBox="0 0 520 240" preserveAspectRatio="none">
        <defs>
          <linearGradient id="tailorThread">
            <stop stopColor="#bb6924" stopOpacity="0" />
            <stop offset=".32" stopColor="#f7b153" />
            <stop offset=".72" stopColor="#c8834c" />
            <stop offset="1" stopColor="#d17c36" stopOpacity="0" />
          </linearGradient>
        </defs>
        {Array.from({ length: 16 }, (_, i) => (
          <path
            key={i}
            fill="none"
            stroke="url(#tailorThread)"
            opacity=".65"
            strokeWidth=".85"
            d={`M0 ${108 + i * 5} C125 ${245 - i * 9} 130 ${12 + i * 6} 256 96 S400 ${257 - i * 7} 520 ${50 + i * 6}`}
          />
        ))}
      </svg>
      <svg viewBox="50 125 1950 1820">
        <image
          href="/landing/match-13.webp"
          width="2048"
          height="2048"
          transform="translate(-77 15) rotate(-12 1000 1024)"
          opacity=".85"
        />
        <image href="/landing/match-14.webp" width="2048" height="2048" />
        <image href="/landing/match-15.webp" width="2048" height="2048" />
        <g transform="translate(1170 1010) scale(1.3)">
          <g className="lens">
            <ellipse rx="246" ry="238" fill="#fff4db" opacity=".78" />
            <image
              href="/landing/match-17.webp"
              width="2048"
              height="2048"
              x="-1273"
              y="-893"
            />
          </g>
        </g>
      </svg>
    </div>
  );
}

export function CopperClip() {
  return (
    <svg aria-hidden="true" className="clip" viewBox="0 0 42 86">
      <defs>
        <linearGradient id="tailorCopper">
          <stop stopColor="#81411f" />
          <stop offset=".3" stopColor="#ffd4ac" />
          <stop offset=".65" stopColor="#b56534" />
          <stop offset="1" stopColor="#783a1c" />
        </linearGradient>
      </defs>
      <path
        d="M35 15V70C35 87 6 87 6 70V13C6 -1 28 -1 28 13V63C28 72 16 72 16 63V18"
        stroke="url(#tailorCopper)"
        strokeWidth="4"
        strokeLinecap="round"
        fill="none"
      />
    </svg>
  );
}

export function FinishPreview({ source }: { source: string }) {
  const [pages, setPages] = useState<string[] | null>(null);
  useEffect(() => {
    let disposed = false;
    let urls: string[] = [];
    const release = () => urls.forEach((url) => URL.revokeObjectURL(url));
    void import("@/lib/typst/compiler")
      .then(({ renderTypstReview }) => renderTypstReview(source))
      .then((result) => {
        urls = result.pages;
        if (disposed) release();
        else setPages(urls);
      })
      .catch(() => {
        if (!disposed) setPages([]);
      });
    return () => {
      disposed = true;
      release();
    };
  }, [source]);

  if (!pages) return <p role="status">Preparing resume preview…</p>;
  if (!pages.length)
    return (
      <p role="status">
        Preview unavailable. Open the editor to check the resume.
      </p>
    );
  return (
    <div
      className="finishPreview"
      tabIndex={0}
      aria-label="Resume preview"
      role="region"
    >
      {pages.map((page, i) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={page}
          src={page}
          alt={`Resume page ${i + 1}`}
          width={612}
          height={792}
        />
      ))}
    </div>
  );
}
