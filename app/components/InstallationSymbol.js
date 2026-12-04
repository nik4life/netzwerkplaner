"use client";
import { symbolGeometry } from "../../lib/symbols.mjs";
export default function InstallationSymbol({ marker, floor, scale = 0.85 }) {
  const g = symbolGeometry(marker, floor, scale);
  return (
    <g
      stroke={g.color}
      fill="none"
      strokeWidth={g.width}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {g.lines.map((line, i) => (
        <polyline key={i} points={line.map((p) => `${p.x},${p.y}`).join(" ")} />
      ))}
      {g.texts.map((t, i) => (
        <text
          key={i}
          x={t.x}
          y={t.y}
          stroke="none"
          fill={g.color}
          fontFamily="Arial, sans-serif"
          fontSize={t.size}
          fontWeight="700"
        >
          {t.text}
        </text>
      ))}
    </g>
  );
}
