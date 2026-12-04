"use client";
import { useState } from "react";
import {
  normalizeProject,
  occupancy,
  KINDS,
  MOUNTS,
} from "../../lib/model.mjs";
function download(blob, name) {
  const url = URL.createObjectURL(blob),
    a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
function filename(name) {
  return (
    name.replace(/[^a-zA-Z0-9äöüÄÖÜß._-]+/g, "_").slice(0, 90) ||
    "Netzwerkplaner"
  );
}
function cell(value) {
  let text = String(value ?? "");
  if (/^[=+@]/.test(text)) text = "'" + text;
  return '"' + text.replace(/"/g, '""') + '"';
}
export default function ExportButtons({ data, onImport, onMessage }) {
  const [busy, setBusy] = useState("");
  async function open(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      if (file.size > 15 * 1024 * 1024)
        throw new Error("Projektdatei ist zu groß.");
      const project = normalizeProject(JSON.parse(await file.text()));
      if (
        data.floors.some((f) => f.markers.length || f.plan) &&
        !window.confirm("Das aktuelle Projekt durch die Projektdatei ersetzen?")
      )
        return;
      onImport(project);
      onMessage(
        "Projekt geöffnet. Die Originalpläne müssen auf diesem Server vorhanden sein.",
      );
    } catch (e) {
      onMessage(e.message || "Projektdatei konnte nicht geöffnet werden.");
    }
  }
  function save() {
    download(
      new Blob(
        [
          JSON.stringify(
            { format: "netzwerkplaner-project", version: 2, project: data },
            null,
            2,
          ),
        ],
        { type: "application/json" },
      ),
      filename(data.projectName) + ".netzplan.json",
    );
    onMessage(
      "Projektdatei gespeichert. Originalpläne bleiben im Datenverzeichnis dieses Servers.",
    );
  }
  function csv() {
    const headers = [
      "Etage",
      "PDF-Seite",
      "Raum",
      "Raumname",
      "Installation",
      "Montage",
      "Anzahl",
      "RJ45",
      "Schuko",
      "Simplex",
      "Duplex",
      "Zu prüfen",
    ];
    const rows = occupancy(data).map((r) => [
      r.floor,
      r.page,
      r.room,
      r.roomName,
      KINDS[r.kind].label,
      MOUNTS[r.mount],
      r.quantity,
      r.ports,
      r.schuko,
      r.simplex,
      r.duplex,
      r.review,
    ]);
    download(
      new Blob(
        [
          "\ufeff" +
            [headers, ...rows].map((r) => r.map(cell).join(";")).join("\r\n"),
        ],
        { type: "text/csv;charset=utf-8" },
      ),
      filename(data.projectName) + "_Belegung.csv",
    );
  }
  async function exportFile(kind) {
    setBusy(kind);
    onMessage(
      kind === "pdf"
        ? "Plan und Belegungsplan werden als PDF erstellt …"
        : "Excel-Belegungsplan wird erstellt …",
    );
    try {
      const response = await fetch(
        kind === "pdf" ? "/api/export/pdf" : "/api/excel",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ project: data }),
        },
      );
      if (!response.ok) {
        const result = await response.json();
        throw new Error(result.error || "Export fehlgeschlagen.");
      }
      download(
        await response.blob(),
        filename(data.projectName) +
          (kind === "pdf" ? "_Installationsplan.pdf" : "_Belegung.xlsx"),
      );
      onMessage(
        kind === "pdf"
          ? "PDF mit allen Etagen, Legende und Raumbelegung gespeichert."
          : "Excel-Belegungsplan im festen Importschema gespeichert.",
      );
    } catch (e) {
      onMessage(e.message);
    } finally {
      setBusy("");
    }
  }
  return (
    <div className="export-actions" aria-label="Projekt und Export">
      <details>
        <summary className="button">Projekt</summary>
        <div className="menu">
          <button onClick={save}>Projektdatei speichern</button>
          <label>
            Projektdatei öffnen
            <input
              hidden
              type="file"
              accept=".json,.netzplan"
              onChange={open}
            />
          </label>
          <small>PDF-Originale verbleiben auf dem Server.</small>
        </div>
      </details>
      <button className="button" onClick={csv}>
        CSV
      </button>
      <button
        className="button"
        disabled={Boolean(busy)}
        onClick={() => exportFile("excel")}
      >
        {busy === "excel" ? "Excel …" : "Belegung Excel"}
      </button>
      <button
        className="button primary"
        disabled={Boolean(busy) || !data.floors.some((f) => f.plan)}
        onClick={() => exportFile("pdf")}
      >
        {busy === "pdf" ? "PDF …" : "Plan + Belegung PDF"}
      </button>
    </div>
  );
}
