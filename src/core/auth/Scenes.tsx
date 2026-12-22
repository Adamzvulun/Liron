import { INK, OUT } from './ink.ts';
import './scenes.css';

// The waymark post that stands where an address leads nowhere or a screen fails
// (docs/design/grounds.md), drawn as SVG in the page, like every painting (ADR 0025). It is part of
// the startup code, because the error page must not need a download; the gate behind sign-in is in
// GateScene.tsx and loads when it's shown (#991).

/** A lit lantern on its bracket, hanging at (x, y). */
export function Lantern({ x, y, lit = true }: { x: number; y: number; lit?: boolean }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      {lit && <circle r="150" cy="46" fill="url(#scene-glow)" className="scene__flame" />}
      <path d="M0 -30 V0" stroke={INK} strokeWidth="5" />
      <path d="M-16 0 H16 L22 14 H-22 Z" fill="#7A5A2A" {...OUT} />
      <rect
        x="-18"
        y="14"
        width="36"
        height="54"
        rx="4"
        fill={lit ? '#FFD36B' : '#4B3A2C'}
        {...OUT}
      />
      {lit && <ellipse cy="44" rx="7" ry="14" fill="#FFF3C4" />}
      <path d="M0 14 V68 M-18 40 H18" stroke={INK} strokeWidth="2.5" opacity=".6" />
      <path d="M-22 68 H22 L14 80 H-14 Z" fill="#7A5A2A" {...OUT} />
    </g>
  );
}

/**
 * The waymark post, the city's namesake: a signpost with one arm and a lantern. Lit, it shows
 * the way back from an address that leads nowhere; out, it stands by a screen that failed.
 */
export function WaymarkPost({ lit = true }: { lit?: boolean }) {
  return (
    <svg className="scene scene--post" viewBox="0 0 300 380" aria-hidden="true">
      <defs>
        <radialGradient id="scene-glow">
          <stop offset="0" stopColor="#FFE7A0" stopOpacity=".55" />
          <stop offset=".45" stopColor="#FFC861" stopOpacity=".18" />
          <stop offset="1" stopColor="#FFB347" stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse cx="150" cy="352" rx="96" ry="16" fill="#1E120B" opacity=".5" />
      <path d="M118 356 L128 318 H172 L182 356 Z" fill="#8C7A68" {...OUT} />
      <rect x="138" y="52" width="24" height="270" rx="4" fill="#7A5A40" {...OUT} />
      <path d="M150 52 L128 30 L150 12 L172 30 Z" fill="#B98A3A" {...OUT} />
      <path d="M162 108 H40 L14 136 L40 164 H162 Z" fill="#D9B68C" {...OUT} />
      <path
        d="M60 128 H140 M60 146 H116"
        stroke={INK}
        strokeWidth="5"
        strokeLinecap="round"
        opacity=".55"
      />
      <path d="M162 86 H236" stroke={INK} strokeWidth="7" strokeLinecap="round" />
      <Lantern x={232} y={116} lit={lit} />
    </svg>
  );
}
