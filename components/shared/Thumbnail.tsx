"use client";
/* eslint-disable @next/next/no-img-element -- provider thumbnails come from arbitrary hosts */
import { useId, useState } from "react";
import type { ArticleCard, Category } from "@/lib/contracts/domain";
import { Flag } from "./Flag";

const THEME: Record<Category | "none", { from: string; to: string; icon: string }> = {
  technology: { from: "#0b3b8c", to: "#1f6feb", icon: "chip" },
  economy: { from: "#0f4c5c", to: "#1c9aa8", icon: "chart" },
  politics: { from: "#3b2f8f", to: "#6d5dfc", icon: "pillar" },
  society: { from: "#7a3e12", to: "#d9822b", icon: "people" },
  none: { from: "#334155", to: "#64748b", icon: "globe" },
};

function Icon({ kind }: { kind: string }) {
  const common = { fill: "none", stroke: "white", strokeWidth: 1.6, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  switch (kind) {
    case "chip":
      return (
        <g {...common}>
          <rect x="34" y="14" width="32" height="32" rx="4" />
          <rect x="42" y="22" width="16" height="16" rx="2" />
          {[20, 27, 34, 41].map((y) => (
            <path key={`l${y}`} d={`M28 ${y}h6M66 ${y}h6`} />
          ))}
          {[40, 47, 54, 61].map((x) => (
            <path key={`t${x}`} d={`M${x} 8v6M${x} 46v6`} />
          ))}
        </g>
      );
    case "chart":
      return (
        <g {...common}>
          <path d="M26 46h48M30 40l10-10 8 6 14-16 8 6" />
          <path d="M62 20h8v8" />
        </g>
      );
    case "pillar":
      return (
        <g {...common}>
          <path d="M28 22l22-10 22 10H28zM30 46h40M32 22v20M42 22v20M58 22v20M68 22v20" />
        </g>
      );
    case "people":
      return (
        <g {...common}>
          <circle cx="40" cy="22" r="6" />
          <circle cx="60" cy="22" r="6" />
          <path d="M28 46c0-7 5-12 12-12s12 5 12 12M48 46c0-7 5-12 12-12s12 5 12 12" />
        </g>
      );
    default:
      return (
        <g {...common}>
          <circle cx="50" cy="30" r="16" />
          <path d="M34 30h32M50 14c6 6 6 26 0 32M50 14c-6 6-6 26 0 32" />
        </g>
      );
  }
}

/**
 * Article thumbnail. Uses the provider's image when one exists; otherwise a category
 * illustration with the related countries' flags — never a stock photo that could be
 * mistaken for the article's own picture.
 */
export function Thumbnail({ a, className = "" }: { a: ArticleCard; className?: string }) {
  const [failed, setFailed] = useState(false);
  const gridId = useId();
  const flags = a.countries.filter((c) => c.role !== "background").slice(0, 2);
  if (a.image_url && !failed) {
    return (
      <img
        src={a.image_url}
        alt=""
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`aspect-[16/7] w-full rounded-lg object-cover ${className}`}
      />
    );
  }
  const t = THEME[a.category ?? "none"];
  return (
    <div
      aria-hidden
      className={`relative aspect-[16/7] w-full overflow-hidden rounded-lg ${className}`}
      style={{ background: `linear-gradient(135deg, ${t.from}, ${t.to})` }}
    >
      <svg viewBox="0 0 100 60" className="absolute inset-0 h-full w-full opacity-90" preserveAspectRatio="xMidYMid meet">
        <defs>
          <pattern id={gridId} width="8" height="8" patternUnits="userSpaceOnUse">
            <path d="M8 0H0V8" fill="none" stroke="white" strokeOpacity="0.08" strokeWidth="0.5" />
          </pattern>
        </defs>
        <rect width="100" height="60" fill={`url(#${gridId})`} />
        <Icon kind={t.icon} />
      </svg>
      {flags.length > 0 && (
        <div className="absolute bottom-2 left-2 flex gap-1">
          {flags.map((c) => (
            <Flag key={c.code} code={c.code} className="h-4 w-6 shadow-sm" />
          ))}
        </div>
      )}
    </div>
  );
}
