export const STORAGE_KEY = "netzwerkplaner-project-v2";
export const KINDS = {
  data: { label: "Netzwerkdose", code: "RJ45", color: "#005cc5", socket: true },
  schuko: { label: "Schuko 230 V", code: "S", color: "#b84b00" },
  intercom: {
    label: "Schneider Intercom",
    code: "IC",
    color: "#716000",
    simplex: true,
  },
  video: {
    label: "Video / Kamera",
    code: "KAM",
    color: "#716000",
    simplex: true,
  },
  zukoSocket: {
    label: "ZUKO mit Dose",
    code: "ZUKO",
    color: "#087326",
    simplex: true,
    socket: true,
  },
  zukoCable: {
    label: "ZUKO ohne Dose",
    code: "ZUKO",
    color: "#7540ab",
    simplex: true,
  },
  patch: { label: "19-Zoll-Patchfeld", code: "PF", color: "#7425a1" },
};
export const MOUNTS = {
  bk: "Brüstungskanal",
  wall: "Wand / Aufputz",
  ceiling: "Decke",
  other: "Sonstige Montage",
};
export const uid = (prefix = "id") =>
  `${prefix}-${globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`}`;
export const clamp = (n, min = 0, max = 100) =>
  Math.max(min, Math.min(max, Number(n) || 0));
export const count = (n, fallback = 1) =>
  Math.max(1, Math.min(500, Math.floor(Number(n) || fallback)));
export const roomKey = (s) =>
  String(s ?? "")
    .trim()
    .toLowerCase()
    .replace(/^(-?)0+(?=\d)/, "$1");
export const floorKey = (s) =>
  String(s ?? "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
export const newFloor = (name = "EG") => ({
  id: uid("floor"),
  name,
  plan: null,
  markers: [],
  channels: [],
  rooms: [],
});
export function newProject() {
  const floor = newFloor();
  return {
    version: 2,
    projectName: "Neues Installationsprojekt",
    workflow: "manual",
    activeFloorId: floor.id,
    symbolScale: 0.85,
    floors: [floor],
  };
}
export function normalizeProject(raw) {
  const data = raw?.format === "netzwerkplaner-project" ? raw.project : raw;
  if (
    !data ||
    !Array.isArray(data.floors) ||
    !data.floors.length ||
    data.floors.length > 100
  )
    throw new Error("Die Projektdatei enthält keine gültigen Etagen.");
  const ids = new Set();
  const floors = data.floors.map((f) => {
    const id = typeof f.id === "string" && !ids.has(f.id) ? f.id : uid("floor");
    ids.add(id);
    const rooms = (f.rooms || [])
      .filter((r) => r?.number)
      .map((r) => ({
        ...r,
        id: r.id || uid("room"),
        number: String(r.number),
        x: clamp(r.x),
        y: clamp(r.y),
      }));
    const channels = (f.channels || []).map((c) => ({
      ...c,
      id: c.id || uid("bk"),
      x1: clamp(c.x1),
      y1: clamp(c.y1),
      x2: clamp(c.x2),
      y2: clamp(c.y2),
      side: c.side === -1 ? -1 : 1,
    }));
    const markers = (f.markers || []).slice(0, 10000).map((m) => {
      const legacy = !m.kind;
      const mount =
        m.mount ||
        {
          bruestsung: "bk",
          aufputz: "wall",
          decke: "ceiling",
          sonder: "other",
        }[m.type] ||
        "wall";
      return {
        ...m,
        id: m.id || uid("point"),
        kind: KINDS[m.kind] ? m.kind : "data",
        mount: MOUNTS[mount] ? mount : "wall",
        quantity: count(
          legacy ? (count(m.ports) > 2 ? m.ports : 1) : m.quantity,
        ),
        ports:
          m.kind === "data"
            ? m.ports === 1
              ? 1
              : 2
            : legacy
              ? count(m.ports) > 2
                ? 1
                : count(m.ports)
              : 0,
        x: clamp(m.x),
        y: clamp(m.y),
        angle: Number(m.angle) || 0,
        note: String(m.note || "").slice(0, 1000),
        roomId: rooms.some((r) => r.id === m.roomId) ? m.roomId : null,
        roomSource: m.roomSource || "unassigned",
        channelId:
          mount === "bk" && channels.some((c) => c.id === m.channelId)
            ? m.channelId
            : null,
        // Old multi-port points remain quantitatively intact; migration does not silently drop ports.
        legacyGrouped: legacy ? count(m.ports) > 2 : Boolean(m.legacyGrouped),
      };
    });
    const plan = f.plan
      ? {
          ...f.plan,
          page: count(f.plan.page),
          pageCount: count(f.plan.pageCount),
          width: Number(f.plan.width) || 1190,
          height: Number(f.plan.height) || 842,
        }
      : null;
    return {
      ...f,
      id,
      name: String(f.name || "Etage").slice(0, 80),
      plan,
      rooms,
      channels,
      markers,
    };
  });
  return {
    version: 2,
    projectName: String(data.projectName || "Installationsprojekt").slice(
      0,
      150,
    ),
    workflow: data.workflow === "excel" ? "excel" : "manual",
    symbolScale: clamp(data.symbolScale ?? 0.85, 0.4, 2),
    activeFloorId: floors.some((f) => f.id === data.activeFloorId)
      ? data.activeFloorId
      : floors[0].id,
    floors,
  };
}
export function markerTotals(m) {
  const n = count(m.quantity);
  const ports =
    m.kind === "data"
      ? n * (m.ports === 1 ? 1 : 2)
      : m.kind === "patch"
        ? n
        : 0;
  return {
    points: 1,
    ports,
    schuko: m.kind === "schuko" ? n : 0,
    simplex: KINDS[m.kind]?.simplex ? n : 0,
    duplex:
      m.kind === "data"
        ? m.legacyGrouped
          ? Math.ceil(ports / 2)
          : n
        : m.kind === "patch"
          ? Math.ceil(n / 2)
          : 0,
    sockets: m.kind === "data" ? ports : m.kind === "zukoSocket" ? n : 0,
  };
}
export function totals(markers = []) {
  const result = {
    points: 0,
    ports: 0,
    schuko: 0,
    simplex: 0,
    duplex: 0,
    sockets: 0,
  };
  for (const m of markers) {
    const t = markerTotals(m);
    for (const k of Object.keys(result)) result[k] += t[k];
  }
  return result;
}
export function occupancy(project) {
  const rows = new Map();
  for (const floor of project.floors)
    for (const marker of floor.markers) {
      const room = floor.rooms.find((r) => r.id === marker.roomId);
      const key = `${floor.id}/${room?.id || "?"}/${marker.kind}/${marker.mount}/${marker.kind === "data" ? marker.ports : ""}`;
      if (!rows.has(key))
        rows.set(key, {
          key,
          floorId: floor.id,
          floor: floor.name,
          page: floor.plan?.page || 1,
          room: room?.number || "Nicht zugeordnet",
          roomName: room?.name || "",
          kind: marker.kind,
          mount: marker.mount,
          quantity: 0,
          ports: 0,
          schuko: 0,
          simplex: 0,
          duplex: 0,
          review: 0,
        });
      const r = rows.get(key),
        t = markerTotals(marker);
      r.quantity += count(marker.quantity);
      for (const k of ["ports", "schuko", "simplex", "duplex"]) r[k] += t[k];
      if (marker.roomSource === "suggested" || marker.placementReview || !room)
        r.review++;
    }
  return [...rows.values()].sort(
    (a, b) =>
      a.floor.localeCompare(b.floor, "de") ||
      a.room.localeCompare(b.room, "de", { numeric: true }) ||
      a.kind.localeCompare(b.kind),
  );
}
export function pointOnChannel(c, t) {
  return { x: c.x1 + (c.x2 - c.x1) * t, y: c.y1 + (c.y2 - c.y1) * t };
}
export function projectOnChannel(p, c, size) {
  const w = size.width,
    h = size.height,
    dx = ((c.x2 - c.x1) * w) / 100,
    dy = ((c.y2 - c.y1) * h) / 100;
  const t = clamp(
    ((((p.x - c.x1) * w) / 100) * dx + (((p.y - c.y1) * h) / 100) * dy) /
      (dx * dx + dy * dy || 1),
    0,
    1,
  );
  const q = pointOnChannel(c, t);
  return {
    ...q,
    t,
    distance: Math.hypot(((q.x - p.x) * w) / 100, ((q.y - p.y) * h) / 100),
    length: Math.hypot(dx, dy),
  };
}
export function snapPoint(p, floor, ignoreId, scale = 0.85) {
  const size = floor.plan || { width: 1190, height: 842 };
  const best = floor.channels
    .map((c) => ({ channel: c, ...projectOnChannel(p, c, size) }))
    .sort((a, b) => a.distance - b.distance)[0];
  if (!best || best.distance > 24) return { ...p, channelId: null };
  const gap = (36 * scale) / Math.max(best.length, 1);
  const taken = floor.markers
    .filter((m) => m.id !== ignoreId && m.channelId === best.channel.id)
    .map((m) => m.channelT ?? projectOnChannel(m, best.channel, size).t);
  const free = (t) =>
    t >= 0 && t <= 1 && taken.every((x) => Math.abs(t - x) >= gap);
  let t = best.t;
  if (!free(t)) {
    const candidates = Array.from({ length: 100 }, (_, i) => [
      t + (i + 1) * gap,
      t - (i + 1) * gap,
    ])
      .flat()
      .filter(free);
    if (!candidates.length)
      return { ...p, channelId: null, placementReview: true };
    t = candidates[0];
  }
  return {
    ...pointOnChannel(best.channel, t),
    channelId: best.channel.id,
    channelT: t,
  };
}
