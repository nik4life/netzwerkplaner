import { KINDS } from "./model.mjs";

// IEC 60617 basic installation geometry: S00465 telecom socket, S00460 protective-contact socket.
// IC, KAM and ZUKO without socket depict cable ends, qualified by their functional label.
export function symbolGeometry(marker, floor, scale = 0.85) {
  const channel = floor.channels?.find((c) => c.id === marker.channelId);
  const w = floor.plan?.width || 1190,
    h = floor.plan?.height || 842;
  const angle = channel
    ? Math.atan2((channel.y2 - channel.y1) * h, (channel.x2 - channel.x1) * w) +
      (channel.side === -1 ? Math.PI : 0)
    : ((marker.angle || 0) * Math.PI) / 180;
  const cos = Math.cos(angle),
    sin = Math.sin(angle),
    ox = (marker.x * w) / 100,
    oy = (marker.y * h) / 100;
  const pt = ([x, y]) => ({
    x: ox + scale * (x * cos - y * sin),
    y: oy + scale * (x * sin + y * cos),
  });
  const lines = [
      [
        [0, 0],
        [0, 8],
      ],
    ],
    text = [];
  if (marker.kind === "schuko") {
    lines.push([
      [-4, 8],
      [4, 8],
    ]);
    const arc = Array.from({ length: 17 }, (_, i) => {
      const a = Math.PI - (i * Math.PI) / 16;
      return [4 * Math.cos(a), 12 - 4 * Math.sin(a)];
    });
    lines.push(arc);
    text.push({ at: [8, 11], text: String(marker.quantity || 1) });
  } else if (marker.kind === "data" || marker.kind === "zukoSocket") {
    lines.push([
      [-4, 11],
      [-4, 8],
      [4, 8],
      [4, 11],
    ]);
    const n =
      marker.kind === "data"
        ? (marker.ports || 2) * (marker.quantity || 1)
        : marker.quantity || 1;
    text.push({ at: [7, 11], text: String(n) });
  } else if (marker.kind === "patch") {
    lines.push([
      [-6, 6],
      [6, 6],
      [6, 13],
      [-6, 13],
      [-6, 6],
    ]);
    text.push({ at: [9, 11], text: String(marker.quantity || 1) });
  } else {
    lines.push([
      [-3, 11],
      [3, 7],
    ]);
    text.push({ at: [7, 11], text: String(marker.quantity || 1) });
  }
  if (marker.kind !== "data" && marker.kind !== "schuko")
    text.push({ at: [-7, 21], text: KINDS[marker.kind]?.code || "?" });
  if (marker.mount === "ceiling")
    text.push({ at: [12 + text[0].text.length * 4, 11], text: "D" });
  const transformed = lines.map((points) => points.map(pt));
  const points = transformed.flat();
  const bounds = {
    x1: Math.min(...points.map((p) => p.x)),
    x2: Math.max(...points.map((p) => p.x)),
    y1: Math.min(...points.map((p) => p.y)),
    y2: Math.max(...points.map((p) => p.y)),
  };
  const occupied = [bounds],
    size = 6.5 * scale,
    padding = 1.5 * scale;
  const texts = text.map((t) => {
    const position = pt(t.at),
      width = t.text.length * size * 0.65;
    if (cos < -0.1) position.x -= width;
    const center = {
      x: (bounds.x1 + bounds.x2) / 2,
      y: (bounds.y1 + bounds.y2) / 2,
    };
    const dx = position.x + width / 2 - center.x,
      dy = position.y - size / 2 - center.y,
      length = Math.hypot(dx, dy) || 1;
    let box;
    for (let i = 0; i < 80; i++) {
      box = {
        x1: position.x - padding,
        x2: position.x + width + padding,
        y1: position.y - size - padding,
        y2: position.y + padding,
      };
      if (
        !occupied.some(
          (b) =>
            box.x1 < b.x2 && box.x2 > b.x1 && box.y1 < b.y2 && box.y2 > b.y1,
        )
      )
        break;
      position.x += (dx / length) * scale;
      position.y += (dy / length) * scale;
    }
    occupied.push(box);
    return { ...position, text: t.text, size };
  });
  return {
    lines: transformed,
    texts,
    color: KINDS[marker.kind]?.color || "#005cc5",
    width: 1 * scale,
    anchor: { x: ox, y: oy },
  };
}
