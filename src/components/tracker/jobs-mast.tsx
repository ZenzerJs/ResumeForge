import type { ReactNode } from "react";
import { StudioSpotArt } from "@/components/design-system/studio-spot-art";
import { WorkspaceArt } from "@/components/design-system/workspace-art";
import "./jobs-board.css";

export function JobsMast({ title, description, scene, children }: {
  title: ReactNode;
  description: string;
  scene?: "portfolio" | "report";
  children: ReactNode;
}) {
  return (
    <header className="jobsMast">
      <div>
        <h1 data-testid="tracker-page-title">{title}</h1>
        <p>{description}</p>
      </div>
      <svg className="jobsMap" aria-hidden="true" viewBox="0 0 600 180" fill="none">
        <g stroke="#d7945c" strokeWidth=".8" opacity=".4">
          {Array.from({ length: 15 }, (_, i) => (
            <path key={i} transform={`translate(${i * 4} ${i * 5})`}
              d="M-18 72 C62 117 145 -45 235 14 S275 112 370 80 S496 -10 623 56" />
          ))}
        </g>
        <path d="M55 115 Q120 122 155 78 T268 65 Q313 116 436 83" stroke="#e5ac7a" strokeWidth="1.6" strokeDasharray="3 6" strokeLinecap="round" />
        <g fill="#171312" stroke="#e5ac7a" strokeWidth="2">
          <circle cx="155" cy="78" r="5" />
          <circle cx="268" cy="65" r="5" />
        </g>
      </svg>
      <div className="jobsArt" aria-hidden="true">
        {scene ? <WorkspaceArt scene={scene} /> : <StudioSpotArt variant="tracker-empty" size={184} />}
        <span className={scene ? "jobsSlip jobsCount" : "jobsSlip"}>
          {children}
        </span>
      </div>
    </header>
  );
}
