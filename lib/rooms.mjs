import { roomKey, uid } from "./model.mjs";

const ROOM_WORDS =
  /büro|buero|office|raum|zimmer|flur|treppe|vorraum|wache|küche|kueche|wc|lager|archiv|werkstatt|technik|seminar|eingang|windfang|besprechung|umkleide|garderobe|toilette|schleuse|teeküche|terrasse|schlaf|bad|server|bmz/i;
// Text items are already in the displayed PDF viewport, including page rotation/crop.
export function detectRooms(items, width, height) {
  const labels = items.filter((t) => /^\s*-?\d{1,4}[a-z]?\s*$/i.test(t.text));
  const candidates = [];
  for (const item of labels) {
    const nearby = items.filter(
      (t) =>
        t !== item &&
        Math.abs(t.x - item.x) < Math.max(90, item.height * 15) &&
        t.y >= item.y - item.height &&
        t.y - item.y < Math.max(65, item.height * 11),
    );
    const name = nearby
      .filter((t) => ROOM_WORDS.test(t.text))
      .sort(
        (a, b) =>
          Math.hypot(a.x - item.x, a.y - item.y) -
          Math.hypot(b.x - item.x, b.y - item.y),
      )[0];
    if (!name || Math.abs(name.x - item.x) > Math.max(35, item.height * 6))
      continue;
    if (item.y < height * 0.1 || item.x > width * 0.92) continue;
    const area = nearby.some((t) => /\d[.,]\d+\s*m[²2]?/.test(t.text));
    candidates.push({
      id: uid("room"),
      number: item.text.trim(),
      name: name.text.trim(),
      x: ((item.x + item.width / 2) / width) * 100,
      y: (item.y / height) * 100,
      source: "pdf",
      confidence: area ? "high" : "medium",
      labelHeight: (item.height / height) * 100,
    });
  }
  // Duplicate room labels often occur in title blocks, schedules, or overlapping text layers.
  const unique = new Map();
  for (const room of candidates) {
    const key = roomKey(room.number),
      existing = unique.get(key);
    if (
      !existing ||
      (room.confidence === "high" && existing.confidence !== "high")
    )
      unique.set(key, room);
  }
  return [...unique.values()];
}
export function assignRoom(point, rooms, size = { width: 1190, height: 842 }) {
  const inside = rooms.filter(
    (r) =>
      r.bounds &&
      point.x >= r.bounds.x1 &&
      point.x <= r.bounds.x2 &&
      point.y >= r.bounds.y1 &&
      point.y <= r.bounds.y2,
  );
  if (inside.length === 1)
    return { roomId: inside[0].id, roomSource: "region" };
  if (inside.length > 1) return { roomId: null, roomSource: "unassigned" };
  const near = rooms
    .map((r) => ({
      room: r,
      d: Math.hypot(
        ((r.x - point.x) * size.width) / 100,
        ((r.y - point.y) * size.height) / 100,
      ),
    }))
    .sort((a, b) => a.d - b.d);
  const first = near[0];
  if (
    !first ||
    first.d > Math.min(size.width, size.height) * 0.18 ||
    (near[1] && near[1].d - first.d < 8)
  )
    return { roomId: null, roomSource: "unassigned" };
  // A text label is not a wall boundary. Keep nearest-label attribution explicitly reviewable.
  return { roomId: first.room.id, roomSource: "suggested" };
}
export function mergeDetectedRooms(current, detected) {
  const result = current.filter((r) => r.source === "manual" || r.bounds);
  for (const r of detected) {
    const old = current.find((o) => roomKey(o.number) === roomKey(r.number));
    if (!result.some((o) => roomKey(o.number) === roomKey(r.number)))
      result.push({ ...r, id: old?.id || r.id });
  }
  return result;
}
