"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import PdfPlan from "./PdfPlan";
import InstallationSymbol from "./InstallationSymbol";
import ExportButtons from "./ExportButtons";
import {
  KINDS,
  MOUNTS,
  STORAGE_KEY,
  newProject,
  newFloor,
  normalizeProject,
  uid,
  clamp,
  count,
  roomKey,
  totals,
  occupancy,
  snapPoint,
  pointOnChannel,
} from "../../lib/model.mjs";
import { assignRoom, mergeDetectedRooms } from "../../lib/rooms.mjs";
import { previewImport, applyImport } from "../../lib/import-model.mjs";

export default function Planner() {
  const [data, setData] = useState(null),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState("");
  const [tool, setTool] = useState("point"),
    [kind, setKind] = useState("data"),
    [mount, setMount] = useState("bk"),
    [quantity, setQuantity] = useState(1),
    [ports, setPorts] = useState(2);
  const [selection, setSelection] = useState(null),
    [channelSelection, setChannelSelection] = useState(null),
    [first, setFirst] = useState(null);
  const [zoom, setZoom] = useState(1),
    [pan, setPan] = useState({ x: 0, y: 0 }),
    [box, setBox] = useState({ width: 900, height: 650 });
  const [roomNumber, setRoomNumber] = useState(""),
    [roomName, setRoomName] = useState(""),
    [showRooms, setShowRooms] = useState(false),
    [roomPanel, setRoomPanel] = useState(false);
  const [importRows, setImportRows] = useState([]),
    [importErrors, setImportErrors] = useState([]),
    [importName, setImportName] = useState("");
  const stage = useRef(null),
    surface = useRef(null),
    drag = useRef(null),
    suppressClick = useRef(false),
    undo = useRef([]);
  useEffect(() => {
    try {
      const saved =
        localStorage.getItem(STORAGE_KEY) ||
        localStorage.getItem("netzwerkplaner-project-v1");
      setData(saved ? normalizeProject(JSON.parse(saved)) : newProject());
    } catch (e) {
      setNotice(
        `Gespeichertes Projekt konnte nicht geladen werden: ${e.message}`,
      );
      setData(newProject());
    }
  }, []);
  useEffect(() => {
    if (data)
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
      } catch {
        setNotice(
          "Browserspeicher voll. Bitte die Projektdatei herunterladen.",
        );
      }
  }, [data]);
  useEffect(() => {
    if (!stage.current) return;
    const observer = new ResizeObserver(([e]) =>
      setBox({ width: e.contentRect.width, height: e.contentRect.height }),
    );
    observer.observe(stage.current);
    return () => observer.disconnect();
  }, [Boolean(data)]);
  const floor =
    data?.floors.find((f) => f.id === data.activeFloorId) || data?.floors[0];
  const selected = floor?.markers.find((m) => m.id === selection),
    channel = floor?.channels.find((c) => c.id === channelSelection);
  const planSize = floor?.plan || { width: 1190, height: 842 };
  const fit = Math.min(
    box.width / planSize.width,
    box.height / planSize.height,
  );
  const stats = useMemo(() => totals(floor?.markers), [floor?.markers]);
  const building = useMemo(
    () => totals(data?.floors.flatMap((f) => f.markers)),
    [data],
  );
  const table = useMemo(() => (data ? occupancy(data) : []), [data]);
  const preview = useMemo(
    () => (data ? previewImport(importRows, data) : []),
    [importRows, data],
  );
  const reviewCount =
    floor?.markers.filter(
      (m) => m.placementReview || m.roomSource === "suggested" || !m.roomId,
    ).length || 0;
  function checkpoint() {
    undo.current.push(structuredClone(data));
    if (undo.current.length > 30) undo.current.shift();
  }
  function patchFloor(fn, id = floor.id) {
    setData((current) => ({
      ...current,
      floors: current.floors.map((f) => (f.id === id ? fn(f) : f)),
    }));
  }
  function updateMarker(id, change) {
    patchFloor((f) => ({
      ...f,
      markers: f.markers.map((m) => (m.id === id ? { ...m, ...change } : m)),
    }));
  }
  function resetView() {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }
  function active(id) {
    setData((d) => ({ ...d, activeFloorId: id }));
    setSelection(null);
    setChannelSelection(null);
    setFirst(null);
    resetView();
  }
  function addFloor(reuse = false) {
    const name = window.prompt("Etage, z. B. UG, EG oder OG");
    if (!name?.trim()) return;
    if (
      data.floors.some(
        (f) => f.name.trim().toLowerCase() === name.trim().toLowerCase(),
      )
    ) {
      setNotice("Diese Etagenbezeichnung existiert bereits.");
      return;
    }
    checkpoint();
    const added = newFloor(name.trim());
    if (reuse) added.plan = { ...floor.plan };
    setData((d) => ({
      ...d,
      activeFloorId: added.id,
      floors: [...d.floors, added],
    }));
    setSelection(null);
    resetView();
  }
  async function uploadPlan(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (
      (floor.markers.length || floor.channels.length) &&
      !window.confirm(
        "Plan ersetzen und die Installationen dieser Etage löschen?",
      )
    )
      return;
    const floorId = floor.id;
    setBusy("upload");
    setNotice("Plan wird geladen …");
    try {
      const form = new FormData();
      form.append("file", file);
      const response = await fetch("/api/plans", {
          method: "POST",
          body: form,
        }),
        result = await response.json();
      if (!response.ok) throw new Error(result.error);
      checkpoint();
      patchFloor(
        (f) => ({
          ...f,
          plan: result,
          markers: [],
          channels: [],
          rooms: [],
          recognition: result.mime === "application/pdf" ? null : "scan",
        }),
        floorId,
      );
      setSelection(null);
      setFirst(null);
      resetView();
      setNotice("Plan geladen. Raumnummern werden aus dem PDF-Text erkannt.");
    } catch (e) {
      setNotice(e.message);
    } finally {
      setBusy("");
    }
  }
  const onMetadata = useCallback(
    (meta) => {
      if (!floor) return;
      const id = floor.id;
      setData((d) => ({
        ...d,
        floors: d.floors.map((f) => {
          if (f.id !== id) return f;
          const rooms = mergeDetectedRooms(f.rooms, meta.rooms);
          return {
            ...f,
            plan: {
              ...f.plan,
              width: meta.width,
              height: meta.height,
              pageCount: meta.pageCount,
            },
            rooms,
            recognition: meta.hasText ? "text" : "scan",
            markers: f.markers.map((m) =>
              m.roomSource === "manual"
                ? m
                : { ...m, ...assignRoom(m, rooms, meta) },
            ),
          };
        }),
      }));
    },
    [floor?.id],
  );
  function changePage(page) {
    if (
      (floor.markers.length ||
        floor.channels.length ||
        floor.rooms.some((r) => r.bounds)) &&
      !window.confirm(
        "PDF-Seite wechseln? Installationen und Raumgrenzen dieser Etage werden zurückgesetzt. Für eine zusätzliche Etage „PDF wiederverwenden“ wählen.",
      )
    )
      return;
    checkpoint();
    patchFloor((f) => ({
      ...f,
      plan: { ...f.plan, page: Number(page) },
      markers: [],
      channels: [],
      rooms: [],
      recognition: null,
    }));
    setSelection(null);
    setFirst(null);
    resetView();
  }
  function position(event) {
    const r = surface.current?.getBoundingClientRect();
    return r
      ? {
          x: clamp(((event.clientX - r.left) / r.width) * 100),
          y: clamp(((event.clientY - r.top) / r.height) * 100),
        }
      : null;
  }
  function clickPlan(event) {
    if (suppressClick.current) {
      suppressClick.current = false;
      return;
    }
    if (
      !floor.plan ||
      tool === "pan" ||
      event.target.closest?.("[data-marker]") ||
      (tool !== "point" && event.target.closest?.("[data-channel]"))
    )
      return;
    const p = position(event);
    if (!p) return;
    if (tool === "room" || tool === "channel") {
      if (!first) {
        setFirst(p);
        return;
      }
      if (
        Math.hypot(
          ((p.x - first.x) * planSize.width) / 100,
          ((p.y - first.y) * planSize.height) / 100,
        ) < 8
      ) {
        setNotice("Bitte einen größeren Bereich wählen.");
        return;
      }
      checkpoint();
      if (tool === "room") {
        if (!roomNumber.trim()) {
          setNotice("Zuerst die Raumnummer eingeben.");
          return;
        }
        const bounds = {
          x1: Math.min(p.x, first.x),
          x2: Math.max(p.x, first.x),
          y1: Math.min(p.y, first.y),
          y2: Math.max(p.y, first.y),
        };
        patchFloor((f) => {
          const old = f.rooms.find(
            (r) => roomKey(r.number) === roomKey(roomNumber),
          );
          const room = {
            id: old?.id || uid("room"),
            number: roomNumber.trim(),
            name: roomName.trim() || old?.name || "",
            x: (bounds.x1 + bounds.x2) / 2,
            y: (bounds.y1 + bounds.y2) / 2,
            bounds,
            source: "manual",
          };
          const rooms = [...f.rooms.filter((r) => r.id !== room.id), room];
          return {
            ...f,
            rooms,
            markers: f.markers.map((m) =>
              m.roomSource === "manual"
                ? m
                : { ...m, ...assignRoom(m, rooms, planSize) },
            ),
          };
        });
        setNotice(`Raum ${roomNumber.trim()} als Bereich gespeichert.`);
      } else {
        const mid = { x: (p.x + first.x) / 2, y: (p.y + first.y) / 2 },
          assignment = assignRoom(mid, floor.rooms, planSize),
          room = floor.rooms.find((r) => r.id === assignment.roomId);
        const side =
          room &&
          (p.x - first.x) * (room.y - mid.y) -
            (p.y - first.y) * (room.x - mid.x) <
            0
            ? -1
            : 1;
        const c = {
          id: uid("bk"),
          x1: first.x,
          y1: first.y,
          x2: p.x,
          y2: p.y,
          roomId: room?.id || null,
          side,
        };
        patchFloor((f) => ({ ...f, channels: [...f.channels, c] }));
        setChannelSelection(c.id);
        setSelection(null);
        setNotice(
          "Kanal gezeichnet. Raumzuordnung und Symbolseite bei Bedarf anpassen.",
        );
      }
      setFirst(null);
      return;
    }
    checkpoint();
    const snapped =
      mount === "bk"
        ? snapPoint(p, floor, null, data.symbolScale)
        : { ...p, channelId: null };
    const m = {
      ...snapped,
      id: uid("point"),
      kind,
      mount,
      quantity: count(quantity),
      ports: kind === "data" ? ports : 0,
      note: "",
      angle: 0,
      ...assignRoom(snapped, floor.rooms, planSize),
    };
    patchFloor((f) => ({ ...f, markers: [...f.markers, m] }));
    setSelection(m.id);
    setChannelSelection(null);
  }
  function pointerDown(event, marker) {
    if (tool === "pan") return;
    event.stopPropagation();
    event.preventDefault();
    checkpoint();
    setSelection(marker.id);
    setChannelSelection(null);
    drag.current = {
      id: marker.id,
      x: event.clientX,
      y: event.clientY,
      moved: false,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function pointerMove(event, marker) {
    const d = drag.current;
    if (!d || d.id !== marker.id) return;
    event.stopPropagation();
    if (Math.hypot(event.clientX - d.x, event.clientY - d.y) < 3 && !d.moved)
      return;
    d.moved = true;
    const p = position(event);
    if (!p) return;
    const final =
      marker.mount === "bk"
        ? snapPoint(p, floor, marker.id, data.symbolScale)
        : { ...p, channelId: null };
    updateMarker(marker.id, {
      ...final,
      ...(marker.roomSource === "manual"
        ? {}
        : assignRoom(final, floor.rooms, planSize)),
      placementReview: Boolean(marker.importRoom),
    });
  }
  function endDrag(event) {
    event.stopPropagation();
    suppressClick.current = Boolean(drag.current?.moved);
    drag.current = null;
  }
  function deleteSelected() {
    if (!selected) return;
    checkpoint();
    patchFloor((f) => ({
      ...f,
      markers: f.markers.filter((m) => m.id !== selected.id),
    }));
    setSelection(null);
  }
  function deleteRoom(id) {
    if (
      !window.confirm(
        "Raum entfernen? Seine Installationen bleiben erhalten und werden als nicht zugeordnet angezeigt.",
      )
    )
      return;
    checkpoint();
    patchFloor((f) => ({
      ...f,
      rooms: f.rooms.filter((r) => r.id !== id),
      markers: f.markers.map((m) =>
        m.roomId === id ? { ...m, roomId: null, roomSource: "unassigned" } : m,
      ),
      channels: f.channels.map((c) =>
        c.roomId === id ? { ...c, roomId: null } : c,
      ),
    }));
  }
  async function loadExcel(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setBusy("excel");
    setImportRows([]);
    setImportErrors([]);
    setImportName(file.name);
    try {
      const form = new FormData();
      form.append("file", file);
      const response = await fetch("/api/excel", {
        method: "POST",
        body: form,
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      setImportRows(result.rows);
      setImportErrors(result.errors);
      setNotice(
        `${result.rows.length} Raumzeilen gelesen. Zuordnung vor dem Einzeichnen prüfen.`,
      );
    } catch (e) {
      setImportErrors([{ line: 0, message: e.message }]);
    } finally {
      setBusy("");
    }
  }
  function importExcel() {
    try {
      const next = applyImport(importRows, data);
      checkpoint();
      setData(next);
      setNotice(
        "Excel-Belegung als Platzierungsvorschlag übernommen. Montagepositionen im Plan prüfen und bestätigen.",
      );
      setImportRows([]);
      setImportName("");
    } catch (e) {
      setNotice(e.message);
    }
  }
  function distribute() {
    if (!channel) return;
    const total = floor.markers.filter(
      (m) => m.channelId === channel.id,
    ).length;
    const length = Math.hypot(
      ((channel.x2 - channel.x1) * planSize.width) / 100,
      ((channel.y2 - channel.y1) * planSize.height) / 100,
    );
    if (length / (total + 1) < 30 * data.symbolScale) {
      setNotice(
        "Der Kanal ist für diese Symbolanzahl zu kurz. Kanal verlängern oder Symbolgröße reduzieren.",
      );
      return;
    }
    checkpoint();
    patchFloor((f) => {
      const ids = f.markers
        .filter((m) => m.channelId === channel.id)
        .sort((a, b) => (a.channelT || 0) - (b.channelT || 0))
        .map((m) => m.id);
      return {
        ...f,
        markers: f.markers.map((m) => {
          const i = ids.indexOf(m.id);
          if (i < 0) return m;
          const t = (i + 1) / (ids.length + 1);
          return { ...m, ...pointOnChannel(channel, t), channelT: t };
        }),
      };
    });
  }
  if (!data)
    return <main className="loading">Netzwerkplaner wird geladen …</main>;
  const roomOptions = (
    <>
      <option value="">Nicht zugeordnet</option>
      {floor.rooms.map((r) => (
        <option key={r.id} value={r.id}>
          {r.number} · {r.name}
        </option>
      ))}
    </>
  );
  return (
    <main className="app-shell">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark">NP</span>
          <div>
            <strong>Netzwerkplaner</strong>
            <input
              aria-label="Projektname"
              value={data.projectName}
              onChange={(e) =>
                setData((d) => ({ ...d, projectName: e.target.value }))
              }
            />
          </div>
        </div>
        <ExportButtons
          data={data}
          onImport={(project) => {
            checkpoint();
            setData(project);
            setSelection(null);
            resetView();
          }}
          onMessage={setNotice}
        />
      </header>
      <section className="workflow-switch" aria-label="Planungsmodus">
        <button
          aria-pressed={data.workflow === "manual"}
          className={
            data.workflow === "manual" ? "workflow active" : "workflow"
          }
          onClick={() => setData((d) => ({ ...d, workflow: "manual" }))}
        >
          <span className="step">1</span>
          <span>
            <strong>Im Plan zeichnen</strong>
            <small>
              PDF hochladen, Installationen setzen, Belegung erhalten
            </small>
          </span>
        </button>
        <button
          aria-pressed={data.workflow === "excel"}
          className={data.workflow === "excel" ? "workflow active" : "workflow"}
          onClick={() => setData((d) => ({ ...d, workflow: "excel" }))}
        >
          <span className="step">2</span>
          <span>
            <strong>Mit Excel planen</strong>
            <small>
              Feste Vorlage importieren, Räume abgleichen, Vorschläge prüfen
            </small>
          </span>
        </button>
      </section>
      {notice && (
        <div className="notice" role="status">
          {notice}
          <button onClick={() => setNotice("")} aria-label="Hinweis schließen">
            ×
          </button>
        </div>
      )}
      <nav className="floor-tabs" aria-label="Etagen">
        {data.floors.map((f) => (
          <button
            key={f.id}
            className={floor.id === f.id ? "active" : ""}
            onClick={() => active(f.id)}
          >
            {f.name}
            <span>{f.markers.length}</span>
          </button>
        ))}
        <button onClick={() => addFloor()}>＋ Etage</button>
        {floor.plan && (
          <button onClick={() => addFloor(true)}>PDF wiederverwenden</button>
        )}
        <button
          onClick={() => {
            const name = window.prompt("Etage umbenennen", floor.name);
            if (name?.trim()) patchFloor((f) => ({ ...f, name: name.trim() }));
          }}
        >
          Umbenennen
        </button>
      </nav>
      {data.workflow === "excel" && (
        <section className="import-panel">
          <div>
            <h2>Raumbelegung aus Excel</h2>
            <p>
              Eine Zeile pro Raum. RJ45 zählt Buchsen, Schuko zählt Steckdosen,
              ZUKO / Intercom / Video zählen Simplex-Leitungen.
            </p>
            <div className="button-row">
              <a className="button" href="/api/excel" download>
                Muster-Excel herunterladen
              </a>
              <label className="button primary">
                {busy === "excel" ? "Wird gelesen …" : "Excel hochladen"}
                <input
                  hidden
                  type="file"
                  accept=".xlsx"
                  disabled={Boolean(busy)}
                  onChange={loadExcel}
                />
              </label>
            </div>
          </div>
          {importName && (
            <div className="import-preview">
              <strong>{importName}</strong>
              {importErrors.map((e, i) => (
                <p role="alert" className="error" key={i}>
                  {e.line ? `Zeile ${e.line}: ` : ""}
                  {e.message}
                </p>
              ))}
              {preview.length > 0 && (
                <>
                  <div className="table-scroll">
                    <table>
                      <thead>
                        <tr>
                          <th>Zeile</th>
                          <th>Etage / Seite</th>
                          <th>Raum</th>
                          <th>Zuordnung</th>
                        </tr>
                      </thead>
                      <tbody>
                        {preview.map((p) => (
                          <tr key={p.row.line}>
                            <td>{p.row.line}</td>
                            <td>
                              {p.row.Etage} / {p.row.PDF_Seite}
                            </td>
                            <td>
                              {p.row.Raumnummer} {p.row.Raumname}
                            </td>
                            <td className={p.error ? "error" : ""}>
                              {p.error ||
                                `Bereit${p.replace ? ` · ersetzt ${p.replace} frühere Excel-Punkte` : ""}`}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <button
                    className="button primary"
                    disabled={Boolean(
                      importErrors.length || preview.some((p) => p.error),
                    )}
                    onClick={importExcel}
                  >
                    Belegung als Vorschlag einzeichnen
                  </button>
                  <small>
                    Vorhandene Excel-Punkte dieser Räume werden ersetzt.
                    Manuelle Punkte bleiben erhalten.
                  </small>
                </>
              )}
            </div>
          )}
        </section>
      )}
      <section className="workspace">
        <aside className="sidebar left-sidebar">
          <h2>Plan bearbeiten</h2>
          <div className="tools-tabs">
            {[
              ["point", "Installationen"],
              ["channel", "Kanal"],
              ["room", "Raum"],
              ["pan", "Verschieben"],
            ].map(([value, label]) => (
              <button
                key={value}
                className={tool === value ? "active" : ""}
                onClick={() => {
                  setTool(value);
                  setFirst(null);
                  if (value === "room") setShowRooms(true);
                }}
              >
                {label}
              </button>
            ))}
          </div>
          {tool === "point" && (
            <>
              <label>
                Installation
                <select
                  aria-label="Installation"
                  value={kind}
                  onChange={(e) => {
                    setKind(e.target.value);
                    setQuantity(1);
                    if (
                      [
                        "intercom",
                        "video",
                        "zukoCable",
                        "zukoSocket",
                        "patch",
                      ].includes(e.target.value)
                    )
                      setMount("wall");
                  }}
                >
                  {Object.entries(KINDS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Montage
                <select
                  aria-label="Montage"
                  value={mount}
                  onChange={(e) => setMount(e.target.value)}
                >
                  {Object.entries(MOUNTS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </label>
              {kind === "data" && (
                <label>
                  Buchsen je Dose
                  <select
                    aria-label="Buchsen je Dose"
                    value={ports}
                    onChange={(e) => setPorts(Number(e.target.value))}
                  >
                    <option value={2}>2 · Doppeldose / Duplex</option>
                    <option value={1}>
                      1 · Einfachdose / Duplex mit Reserve
                    </option>
                  </select>
                </label>
              )}
              <label>
                {kind === "schuko"
                  ? "Steckdosen in dieser Gruppe"
                  : kind === "patch"
                    ? "Patchfeld-Ports"
                    : "Anzahl"}
                <input
                  aria-label="Anzahl"
                  type="number"
                  min="1"
                  max="500"
                  value={quantity}
                  onChange={(e) => setQuantity(count(e.target.value))}
                />
              </label>
              <p className="hint">
                Im Plan klicken. BK-Symbole rasten an einem Kanal ein. Mit
                Ziehen verschieben.
              </p>
            </>
          )}
          {tool === "channel" && (
            <p className="hint">
              Start- und Endpunkt anklicken. Danach den Kanal auswählen, seinen
              Raum zuordnen oder die Symbolseite wechseln.
            </p>
          )}
          {tool === "room" && (
            <>
              <label>
                Raumnummer
                <input
                  aria-label="Neue Raumnummer"
                  placeholder="z. B. 035 oder -107"
                  value={roomNumber}
                  onChange={(e) => setRoomNumber(e.target.value)}
                />
              </label>
              <label>
                Raumname
                <input
                  aria-label="Neuer Raumname"
                  placeholder="z. B. Büro"
                  value={roomName}
                  onChange={(e) => setRoomName(e.target.value)}
                />
              </label>
              <p className="hint">
                Zwei gegenüberliegende Ecken markieren. Eine vorhandene
                Raumnummer erhält dadurch genaue Bereichsgrenzen.
              </p>
            </>
          )}
          {tool === "pan" && (
            <p className="hint">
              Den Plan mit gedrückter Maustaste verschieben. Die Zoomtasten
              vergrößern die Darstellung.
            </p>
          )}
          {first && (
            <div className="callout">
              Erster Punkt gesetzt. Jetzt den Endpunkt wählen.
              <button onClick={() => setFirst(null)}>Abbrechen</button>
            </div>
          )}
          <label>
            Symbolgröße · {Math.round(data.symbolScale * 100)} %
            <input
              aria-label="Symbolgröße"
              type="range"
              min=".4"
              max="2"
              step=".05"
              value={data.symbolScale}
              onChange={(e) =>
                setData((d) => ({ ...d, symbolScale: Number(e.target.value) }))
              }
            />
          </label>
          <button
            className="button full"
            onClick={() => {
              const previous = undo.current.pop();
              if (previous) {
                setData(previous);
                setSelection(null);
                setFirst(null);
              }
            }}
          >
            Letzte Änderung zurück
          </button>
          <div className="room-heading">
            <h3>Räume · {floor.rooms.length}</h3>
            <button
              onClick={() => {
                setRoomPanel(!roomPanel);
                setShowRooms(!roomPanel);
              }}
            >
              {roomPanel ? "Schließen" : "Prüfen"}
            </button>
          </div>
          {floor.recognition === "scan" && (
            <p className="callout">
              Kein auswertbarer PDF-Text. Bitte Räume als Bereiche markieren;
              Bildpläne benötigen ebenfalls manuelle Räume.
            </p>
          )}
          {floor.recognition === "text" && !floor.rooms.length && (
            <p className="callout">
              Keine eindeutigen Raumnummern erkannt. Räume bitte ergänzen.
            </p>
          )}
          {roomPanel && (
            <>
              <label className="check">
                <input
                  type="checkbox"
                  checked={showRooms}
                  onChange={(e) => setShowRooms(e.target.checked)}
                />
                Raumpositionen anzeigen
              </label>
              <p className="hint">
                PDF-Text liefert Raumpositionen. Für sichere Zuordnung
                Raumgrenzen markieren. Falsch erkannte Nummern lassen sich
                entfernen.
              </p>
              <div className="room-list">
                {floor.rooms.map((r) => (
                  <div key={r.id}>
                    <button
                      onClick={() => {
                        setRoomNumber(r.number);
                        setRoomName(r.name);
                        setTool("room");
                        setShowRooms(true);
                        setFirst(null);
                      }}
                    >
                      <b>{r.number}</b> {r.name}
                      <small>
                        {r.bounds
                          ? "Bereich festgelegt"
                          : "PDF-Text · Grenze offen"}
                      </small>
                    </button>
                    <button
                      aria-label={`Raum ${r.number} entfernen`}
                      onClick={() => deleteRoom(r.id)}
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            </>
          )}
          <details className="symbol-key">
            <summary>Zeichen und Mengen</summary>
            <p>
              RJ45: Telekommunikationsdose. Schuko: Steckdose mit Schutzkontakt.
              D: Deckenmontage.
            </p>
            <p>
              ZUKO mit Dose: eine RJ45-Buchse. ZUKO ohne Dose, IC und KAM:
              offenes Simplex-Kabelende zum Gerät.
            </p>
            <p>
              Grundzeichen nach IEC 60617 S00460 / S00465, ergänzt um Funktion
              und Stückzahl.
            </p>
          </details>
        </aside>
        <div className="canvas-column">
          <div className="canvas-toolbar">
            <div>
              <strong>{floor.name}</strong>
              <label className="button">
                {busy === "upload"
                  ? "Lädt …"
                  : floor.plan
                    ? "Plan ersetzen"
                    : "Plan hochladen"}
                <input
                  hidden
                  type="file"
                  accept=".pdf,.png,.jpg,.jpeg"
                  onChange={uploadPlan}
                  disabled={Boolean(busy)}
                />
              </label>
              {floor.plan?.mime === "application/pdf" && (
                <label className="page-select">
                  PDF-Seite
                  <select
                    aria-label="PDF-Seite"
                    value={floor.plan.page}
                    onChange={(e) => changePage(e.target.value)}
                  >
                    {Array.from(
                      { length: floor.plan.pageCount || 1 },
                      (_, i) => (
                        <option key={i} value={i + 1}>
                          {i + 1}
                        </option>
                      ),
                    )}
                  </select>
                </label>
              )}
            </div>
            <div className="zoom-controls">
              <button
                aria-label="Verkleinern"
                onClick={() => setZoom((z) => Math.max(0.5, z - 0.25))}
              >
                −
              </button>
              <button onClick={resetView}>{Math.round(zoom * 100)} %</button>
              <button
                aria-label="Vergrößern"
                onClick={() => setZoom((z) => Math.min(6, z + 0.25))}
              >
                ＋
              </button>
            </div>
          </div>
          <div
            className={`plan-stage ${tool === "pan" ? "pan-mode" : ""}`}
            ref={stage}
            onPointerDown={(e) => {
              if (tool === "pan") {
                drag.current = {
                  pan: true,
                  x: e.clientX,
                  y: e.clientY,
                  start: pan,
                };
                e.currentTarget.setPointerCapture(e.pointerId);
              }
            }}
            onPointerMove={(e) => {
              if (drag.current?.pan) {
                const d = drag.current;
                setPan({
                  x: d.start.x + e.clientX - d.x,
                  y: d.start.y + e.clientY - d.y,
                });
              }
            }}
            onPointerUp={() => {
              if (drag.current?.pan) drag.current = null;
            }}
            onPointerCancel={() => {
              drag.current = null;
            }}
          >
            {!floor.plan ? (
              <label className="empty-plan">
                <span className="upload-symbol">＋</span>
                <strong>Gebäudeplan hochladen</strong>
                <span>PDF, PNG oder JPG · bis 40 MB</span>
                <input
                  hidden
                  type="file"
                  accept=".pdf,.png,.jpg,.jpeg"
                  onChange={uploadPlan}
                />
              </label>
            ) : (
              <div
                className="plan-content"
                ref={surface}
                onClick={clickPlan}
                style={{
                  width: planSize.width * fit,
                  height: planSize.height * fit,
                  transform: `translate(-50%, -50%) translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                }}
              >
                {floor.plan.mime === "application/pdf" ? (
                  <PdfPlan
                    key={`${floor.id}-${floor.plan.id}-${floor.plan.page}`}
                    plan={floor.plan}
                    zoom={zoom}
                    onMetadata={onMetadata}
                  />
                ) : (
                  <img
                    className="plan-image"
                    src={floor.plan.url}
                    alt={floor.plan.name}
                    draggable={false}
                  />
                )}
                <svg
                  className="plan-overlay"
                  viewBox={`0 0 ${planSize.width} ${planSize.height}`}
                  aria-label="Installationen auf dem Plan"
                >
                  {showRooms &&
                    floor.rooms.map((r) => (
                      <g key={r.id} className="room-overlay">
                        {r.bounds ? (
                          <rect
                            x={(r.bounds.x1 * planSize.width) / 100}
                            y={(r.bounds.y1 * planSize.height) / 100}
                            width={
                              ((r.bounds.x2 - r.bounds.x1) * planSize.width) /
                              100
                            }
                            height={
                              ((r.bounds.y2 - r.bounds.y1) * planSize.height) /
                              100
                            }
                          />
                        ) : (
                          <circle
                            cx={(r.x * planSize.width) / 100}
                            cy={(r.y * planSize.height) / 100}
                            r={8}
                          />
                        )}
                        <text
                          x={(r.x * planSize.width) / 100 + 10}
                          y={(r.y * planSize.height) / 100}
                          fontSize={10}
                        >
                          {r.number}
                        </text>
                      </g>
                    ))}
                  {floor.channels.map((c) => (
                    <g
                      key={c.id}
                      data-channel={c.id}
                      onClick={(e) => {
                        if (tool === "point") return;
                        e.stopPropagation();
                        setChannelSelection(c.id);
                        setSelection(null);
                      }}
                    >
                      <line
                        className="channel-hit"
                        x1={(c.x1 * planSize.width) / 100}
                        y1={(c.y1 * planSize.height) / 100}
                        x2={(c.x2 * planSize.width) / 100}
                        y2={(c.y2 * planSize.height) / 100}
                      />
                      <line
                        className={
                          c.id === channelSelection
                            ? "channel selected"
                            : "channel"
                        }
                        x1={(c.x1 * planSize.width) / 100}
                        y1={(c.y1 * planSize.height) / 100}
                        x2={(c.x2 * planSize.width) / 100}
                        y2={(c.y2 * planSize.height) / 100}
                      />
                    </g>
                  ))}
                  {floor.markers.map((m) => (
                    <g
                      key={m.id}
                      role="button"
                      tabIndex={0}
                      data-marker={m.id}
                      aria-label={`${KINDS[m.kind].label}, ${MOUNTS[m.mount]}, ${m.quantity}`}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          setSelection(m.id);
                          setChannelSelection(null);
                        }
                      }}
                      onPointerDown={(e) => pointerDown(e, m)}
                      onPointerMove={(e) => pointerMove(e, m)}
                      onPointerUp={endDrag}
                      onPointerCancel={endDrag}
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelection(m.id);
                        setChannelSelection(null);
                      }}
                      className="installation-hit"
                    >
                      <circle
                        cx={(m.x * planSize.width) / 100}
                        cy={
                          (m.y * planSize.height) / 100 + 7 * data.symbolScale
                        }
                        r={17 * data.symbolScale}
                        fill="transparent"
                        stroke={selection === m.id ? "#92b9ea" : "none"}
                        strokeWidth={0.8}
                      />
                      <InstallationSymbol
                        marker={m}
                        floor={floor}
                        scale={data.symbolScale}
                      />
                    </g>
                  ))}
                  {first && (
                    <circle
                      cx={(first.x * planSize.width) / 100}
                      cy={(first.y * planSize.height) / 100}
                      r={4}
                      fill="#b84b00"
                    />
                  )}
                </svg>
              </div>
            )}
          </div>
          <div className="canvas-footer">
            <span>{floor.plan?.name || "Noch kein Plan"}</span>
            <span>
              {floor.markers.length} Punkte · {floor.channels.length} Kanäle ·{" "}
              {floor.rooms.length} Räume
            </span>
          </div>
        </div>
        <aside className="sidebar right-sidebar">
          <h2>Belegung dieser Etage</h2>
          <div className="stat-grid">
            <div>
              <strong>{stats.ports}</strong>
              <span>Netzwerkanschlüsse</span>
            </div>
            <div>
              <strong>{stats.schuko}</strong>
              <span>Schuko</span>
            </div>
            <div>
              <strong>{stats.simplex}</strong>
              <span>Simplex-Systemleitungen</span>
            </div>
            <div>
              <strong>{stats.duplex}</strong>
              <span>Duplex-Leitungen</span>
            </div>
          </div>
          {reviewCount > 0 && (
            <p className="callout">
              {reviewCount} Punkt(e): Raum oder Montageposition noch prüfen.
            </p>
          )}
          {selected ? (
            <section className="selection-panel">
              <h3>Installation bearbeiten</h3>
              <strong>{KINDS[selected.kind].label}</strong>
              <label>
                Raum
                <select
                  aria-label="Ausgewählter Raum"
                  value={selected.roomId || ""}
                  onChange={(e) =>
                    updateMarker(selected.id, {
                      roomId: e.target.value || null,
                      roomSource: e.target.value ? "manual" : "unassigned",
                    })
                  }
                >
                  {roomOptions}
                </select>
              </label>
              {selected.roomSource === "suggested" && (
                <small>
                  Automatischer Vorschlag anhand des nächsten Raumtextes. Bitte
                  bestätigen.
                </small>
              )}
              <label>
                Montage
                <select
                  aria-label="Ausgewählte Montage"
                  value={selected.mount}
                  onChange={(e) =>
                    updateMarker(selected.id, {
                      mount: e.target.value,
                      channelId: null,
                      channelT: null,
                    })
                  }
                >
                  {Object.entries(MOUNTS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {selected.kind === "patch" ? "Ports" : "Anzahl"}
                <input
                  type="number"
                  min="1"
                  max="500"
                  value={selected.quantity}
                  onChange={(e) =>
                    updateMarker(selected.id, {
                      quantity: count(e.target.value),
                    })
                  }
                />
              </label>
              {selected.kind === "data" && (
                <label>
                  Buchsen je Dose
                  <select
                    value={selected.ports}
                    onChange={(e) =>
                      updateMarker(selected.id, {
                        ports: Number(e.target.value),
                        legacyGrouped: false,
                      })
                    }
                  >
                    <option value={1}>1</option>
                    <option value={2}>2</option>
                  </select>
                </label>
              )}
              <label>
                Drehung
                <input
                  type="number"
                  step="15"
                  value={selected.angle || 0}
                  disabled={Boolean(selected.channelId)}
                  onChange={(e) =>
                    updateMarker(selected.id, {
                      angle: Number(e.target.value) || 0,
                    })
                  }
                />
              </label>
              <label>
                Notiz
                <textarea
                  rows="2"
                  value={selected.note}
                  onChange={(e) =>
                    updateMarker(selected.id, { note: e.target.value })
                  }
                />
              </label>
              {selected.channelId && (
                <p className="good">Am Brüstungskanal verankert</p>
              )}
              <button
                className="button primary full"
                disabled={!selected.roomId}
                onClick={() =>
                  updateMarker(selected.id, {
                    roomSource: "manual",
                    placementReview: false,
                  })
                }
              >
                Raum und Position bestätigen
              </button>
              <button className="button danger full" onClick={deleteSelected}>
                Installation löschen
              </button>
            </section>
          ) : channel ? (
            <section className="selection-panel">
              <h3>Brüstungskanal</h3>
              <label>
                Raum für Excel-Platzierung
                <select
                  aria-label="Kanalraum"
                  value={channel.roomId || ""}
                  onChange={(e) =>
                    patchFloor((f) => ({
                      ...f,
                      channels: f.channels.map((c) =>
                        c.id === channel.id
                          ? { ...c, roomId: e.target.value || null }
                          : c,
                      ),
                    }))
                  }
                >
                  {roomOptions}
                </select>
              </label>
              <button
                className="button full"
                onClick={() =>
                  patchFloor((f) => ({
                    ...f,
                    channels: f.channels.map((c) =>
                      c.id === channel.id
                        ? { ...c, side: c.side === -1 ? 1 : -1 }
                        : c,
                    ),
                  }))
                }
              >
                Symbolseite wechseln
              </button>
              <button className="button full" onClick={distribute}>
                Symbole gleichmäßig verteilen
              </button>
              <button
                className="button danger full"
                onClick={() => {
                  checkpoint();
                  patchFloor((f) => ({
                    ...f,
                    channels: f.channels.filter((c) => c.id !== channel.id),
                    markers: f.markers.map((m) =>
                      m.channelId === channel.id
                        ? { ...m, channelId: null, channelT: null }
                        : m,
                    ),
                  }));
                  setChannelSelection(null);
                }}
              >
                Kanal löschen
              </button>
            </section>
          ) : (
            <p className="hint">
              Installation oder Kanal im Plan auswählen, um Details und
              Raumzuordnung zu bearbeiten.
            </p>
          )}
          <div className="building-total">
            <strong>Gebäude gesamt</strong>
            <span>
              {building.ports} Netzwerk · {building.schuko} Schuko
            </span>
            <span>{building.simplex} Simplex-Systemleitungen</span>
          </div>
        </aside>
      </section>
      <section className="occupancy-panel">
        <div className="section-heading">
          <div>
            <h2>Belegungsplan</h2>
            <p>
              Die Raumbelegung aktualisiert sich beim Zeichnen und beim
              Excel-Import.
            </p>
          </div>
          <span>{table.length} Belegungszeilen</span>
        </div>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                {[
                  "Etage / Seite",
                  "Raum",
                  "Installation",
                  "Montage",
                  "Anzahl",
                  "RJ45",
                  "Schuko",
                  "Simplex",
                  "Status",
                ].map((h) => (
                  <th key={h}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {table.map((r) => (
                <tr key={r.key}>
                  <td>
                    {r.floor} / {r.page}
                  </td>
                  <td>
                    <strong>{r.room}</strong>
                    <small>{r.roomName}</small>
                  </td>
                  <td>{KINDS[r.kind].label}</td>
                  <td>{MOUNTS[r.mount]}</td>
                  <td>{r.quantity}</td>
                  <td>{r.ports || "–"}</td>
                  <td>{r.schuko || "–"}</td>
                  <td>{r.simplex || "–"}</td>
                  <td className={r.review ? "needs-review" : "good"}>
                    {r.review ? `${r.review} Punkt(e) prüfen` : "Zugeordnet"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!table.length && (
            <p className="empty-table">
              Installationen einzeichnen oder eine Excel-Belegung importieren.
            </p>
          )}
        </div>
      </section>
    </main>
  );
}
