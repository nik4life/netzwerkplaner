"use client";
import { useEffect, useRef, useState } from "react";
import { detectRooms } from "../../lib/rooms.mjs";
import styles from "./PdfPlan.module.css";
export default function PdfPlan({ plan, zoom = 1, onMetadata }) {
  const canvasRef = useRef(null),
    hostRef = useRef(null),
    metadataRef = useRef(onMetadata);
  metadataRef.current = onMetadata;
  const [page, setPage] = useState(null),
    [error, setError] = useState("");
  useEffect(() => {
    let active = true,
      loading;
    setPage(null);
    setError("");
    (async () => {
      try {
        const pdfjs = await import("pdfjs-dist/build/pdf.mjs");
        pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
        loading = pdfjs.getDocument(plan.url);
        const doc = await loading.promise;
        const pg = await doc.getPage(plan.page || 1);
        if (!active) return;
        const vp = pg.getViewport({ scale: 1 }),
          content = await pg.getTextContent();
        if (!active) return;
        const items = content.items
          .filter((i) => i.str)
          .map((i) => {
            const t = pdfjs.Util.transform(vp.transform, i.transform);
            return {
              text: i.str,
              x: t[4],
              y: t[5],
              width: i.width,
              height: Math.hypot(t[2], t[3]) || i.height || 6,
            };
          });
        metadataRef.current({
          width: vp.width,
          height: vp.height,
          pageCount: doc.numPages,
          rooms: detectRooms(items, vp.width, vp.height),
          hasText: items.some((i) => i.text.trim()),
        });
        setPage(pg);
      } catch (e) {
        if (active) setError(e.message || "PDF konnte nicht angezeigt werden.");
      }
    })();
    return () => {
      active = false;
      loading?.destroy();
    };
  }, [plan.url, plan.page]);
  useEffect(() => {
    if (!page) return;
    let active = true,
      task,
      queue = Promise.resolve();
    const draw = () => {
      task?.cancel();
      queue = queue
        .catch(() => {})
        .then(async () => {
          if (!active || !hostRef.current || !canvasRef.current) return;
          const base = page.getViewport({ scale: 1 }),
            cssWidth = hostRef.current.clientWidth;
          const scale =
            (Math.min(4, Math.max(1, zoom)) *
              Math.min(window.devicePixelRatio || 1, 2) *
              cssWidth) /
            base.width;
          const viewport = page.getViewport({ scale }),
            canvas = canvasRef.current;
          const cap = Math.min(
            1,
            Math.sqrt(24000000 / (viewport.width * viewport.height)),
          );
          const vp = page.getViewport({ scale: scale * cap });
          canvas.dataset.rendered = "false";
          canvas.width = Math.ceil(vp.width);
          canvas.height = Math.ceil(vp.height);
          task = page.render({
            canvasContext: canvas.getContext("2d", { alpha: false }),
            viewport: vp,
          });
          try {
            await task.promise;
            if (active) canvas.dataset.rendered = "true";
          } catch (e) {
            if (active && e.name !== "RenderingCancelledException")
              setError(e.message);
          }
        });
    };
    const observer = new ResizeObserver(draw);
    observer.observe(hostRef.current);
    draw();
    return () => {
      active = false;
      observer.disconnect();
      task?.cancel();
    };
  }, [page, zoom]);
  return (
    <div className={styles.host} ref={hostRef}>
      <canvas ref={canvasRef} className={styles.canvas} />
      {error && (
        <div className={styles.error} role="alert">
          {error}
        </div>
      )}
    </div>
  );
}
