import {
  floorKey,
  roomKey,
  uid,
  snapPoint,
  pointOnChannel,
  totals,
} from "./model.mjs";
export const SCHEMA = "netzwerkplaner-belegung-v1";
export const FIELDS = [
  ["RJ45_BK", "data", "bk"],
  ["RJ45_Wand", "data", "wall"],
  ["RJ45_Decke", "data", "ceiling"],
  ["Patchfeld_Ports", "patch", "wall"],
  ["Schuko_BK", "schuko", "bk"],
  ["Schuko_Wand", "schuko", "wall"],
  ["Schuko_Decke", "schuko", "ceiling"],
  ["ZUKO_mit_Dose", "zukoSocket", "wall"],
  ["ZUKO_ohne_Dose", "zukoCable", "wall"],
  ["Schneider_Intercom", "intercom", "wall"],
  ["Video", "video", "wall"],
  ["RJ45_Sonstige", "data", "other"],
  ["Schuko_Sonstige", "schuko", "other"],
  ...[
    ["Patchfeld", "patch"],
    ["ZUKO_mit_Dose", "zukoSocket"],
    ["ZUKO_ohne_Dose", "zukoCable"],
    ["Schneider_Intercom", "intercom"],
    ["Video", "video"],
  ].flatMap(([name, kind]) =>
    [
      ["BK", "bk"],
      ["Decke", "ceiling"],
      ["Sonstige", "other"],
    ].map(([suffix, mount]) => [`${name}_${suffix}`, kind, mount]),
  ),
];
export const HEADERS = [
  "Etage",
  "PDF_Seite",
  "Raumnummer",
  "Raumname",
  ...FIELDS.map((f) => f[0]),
  "Hinweis",
];

export function projectWorkbookRows(project) {
  const rows = new Map();
  for (const floor of project.floors)
    for (const m of floor.markers) {
      const room = floor.rooms.find((r) => r.id === m.roomId);
      if (!room) continue;
      const key = `${floor.id}/${room.id}`;
      if (!rows.has(key))
        rows.set(key, {
          Etage: floor.name,
          PDF_Seite: floor.plan?.page || 1,
          Raumnummer: room.number,
          Raumname: room.name || "",
          ...Object.fromEntries(FIELDS.map(([h]) => [h, 0])),
          Hinweis: "",
        });
      const field = FIELDS.find(
        ([, kind, mount]) => kind === m.kind && mount === m.mount,
      );
      if (field)
        rows.get(key)[field[0]] +=
          m.kind === "data" ? (m.ports || 2) * m.quantity : m.quantity;
      if (m.roomSource === "suggested" || m.placementReview)
        rows.get(key).Hinweis = "Raumzuordnung / Montageposition noch prüfen";
    }
  return [...rows.values()];
}
export function previewImport(rows, project) {
  return rows.map((row) => {
    const floors = project.floors.filter(
      (f) =>
        floorKey(f.name) === floorKey(row.Etage) &&
        f.plan?.page === row.PDF_Seite,
    );
    const floor = floors.length === 1 ? floors[0] : null;
    const rooms =
      floor?.rooms.filter(
        (r) => roomKey(r.number) === roomKey(row.Raumnummer),
      ) || [];
    const room = rooms.length === 1 ? rooms[0] : null;
    const error = !floor
      ? "Etage / PDF-Seite fehlt oder ist nicht eindeutig."
      : !room
        ? "Raum fehlt oder ist nicht eindeutig. Raum im Plan ergänzen."
        : null;
    const replace =
      floor?.markers.filter((m) => m.importRoom === room?.id).length || 0;
    return { row, floorId: floor?.id, roomId: room?.id, error, replace };
  });
}
export function applyImport(rows, project) {
  const preview = previewImport(rows, project);
  if (preview.some((p) => p.error))
    throw new Error("Erst alle Etagen und Räume zuordnen.");
  const next = structuredClone(project);
  for (const match of preview) {
    const floor = next.floors.find((f) => f.id === match.floorId),
      room = floor.rooms.find((r) => r.id === match.roomId),
      row = match.row;
    floor.markers = floor.markers.filter((m) => m.importRoom !== room.id);
    const pending = [];
    for (const [field, kind, mount] of FIELDS) {
      const n = row[field] || 0;
      if (!n) continue;
      if (kind === "data")
        for (let i = 0; i < Math.ceil(n / 2); i++)
          pending.push({
            kind,
            mount,
            quantity: 1,
            ports: i === Math.floor(n / 2) && n % 2 ? 1 : 2,
          });
      else pending.push({ kind, mount, quantity: n, ports: 0 });
    }
    const channel = floor.channels.find((c) => c.roomId === room.id);
    const bk = pending.filter((m) => m.mount === "bk");
    for (const m of pending) {
      const w = floor.plan.width,
        h = floor.plan.height;
      let point,
        channelId = null,
        channelT = null;
      const gap = 36 * next.symbolScale;
      const free = (p) =>
        floor.markers.every(
          (existing) =>
            Math.hypot(
              ((existing.x - p.x) * w) / 100,
              ((existing.y - p.y) * h) / 100,
            ) >= gap,
        );
      if (m.mount === "bk" && channel) {
        const index = bk.indexOf(m);
        const candidate = snapPoint(
          pointOnChannel(channel, (index + 1) / (bk.length + 1)),
          { ...floor, channels: [channel] },
          null,
          next.symbolScale,
        );
        if (candidate.channelId && free(candidate)) {
          point = candidate;
          channelT = candidate.channelT;
          channelId = channel.id;
        }
      }
      if (!point) {
        // Explicitly a placement proposal, never a claim to have recognised walls/windows.
        const b = room.bounds || {
          x1: Math.max(1, room.x - 7),
          x2: Math.min(99, room.x + 7),
          y1: Math.max(1, room.y + 1),
          y2: Math.min(99, room.y + 15),
        };
        const dx = (gap / w) * 100,
          dy = (gap / h) * 100;
        for (let y = b.y1 + dy / 2; y <= b.y2 - dy / 2 && !point; y += dy)
          for (let x = b.x1 + dx / 2; x <= b.x2 - dx / 2; x += dx)
            if (free({ x, y })) {
              point = { x, y };
              break;
            }
        if (!point)
          throw new Error(
            `Raum ${room.number}: zu wenig Platz für getrennte Symbole. Raumgrenzen vergrößern oder Symbolgröße reduzieren. Der Import wurde nicht übernommen.`,
          );
      }
      floor.markers.push({
        ...m,
        ...point,
        id: uid("import"),
        roomId: room.id,
        roomSource: "manual",
        importRoom: room.id,
        channelId,
        channelT,
        angle: 0,
        placementReview: true,
        note: String(row.Hinweis || ""),
      });
    }
  }
  if (totals(next.floors.flatMap((f) => f.markers)).points > 10000)
    throw new Error(
      "Der Import würde mehr als 10000 Installationspunkte erzeugen.",
    );
  return next;
}
