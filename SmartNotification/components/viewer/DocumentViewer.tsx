import * as React from "react";
import { getDocument, GlobalWorkerOptions } from "pdfjs-dist";
import type { PDFDocumentProxy, TextItem } from "pdfjs-dist/types/src/display/api";
import { ViewerDocumentSource } from "../../services/viewer/DocumentViewerService";

interface Props {
  source: ViewerDocumentSource | null;
  onAttach: (attachment?: { fileName: string; mimeType: string; contentBase64: string }) => void;
  onClose: () => void;
  /**
   * When true (Cognite view mode): only Expand/Collapse, Close, Zoom, and Rotate are shown.
   * Attach, Annotate, Clear Marks, Download, page navigation, and search are all hidden.
   */
  viewOnly?: boolean;
  /**
   * When false (PCF config: EnableAnnotations=No), Annotate and Clear Marks are hidden
   * even in the full (non-viewOnly) mode.
   */
  showAnnotations?: boolean;
}
type AnnotationTool = "pen" | "highlighter" | "eraser";

// Constants
const ANNOTATION_COLORS = ["#d91f1f", "#2d7ff9", "#2f9e44", "#ff922b", "#8e44ad", "#f06595"];
const DEFAULT_PEN_SIZE = 3;
const DEFAULT_HIGHLIGHT_SIZE = 14;
const DEFAULT_ERASER_SIZE = 20;
const DEFAULT_ZOOM = 100;
const MIN_ZOOM = 50;
const MAX_ZOOM = 300;
const ZOOM_STEP = 10;

// Setup PDF.js worker
try {
  GlobalWorkerOptions.workerSrc =
    "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.10.38/pdf.worker.min.mjs";
} catch {
  // Worker setup failed - canvas rendering will continue
}

export const DocumentViewer = ({ source, onAttach, onClose, viewOnly = false, showAnnotations = true }: Props) => {
  // Refs
  const frameRef = React.useRef<HTMLDivElement | null>(null);
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const pdfCanvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const pdfRenderTaskRef = React.useRef<{ cancel: () => void; promise: Promise<void> } | null>(null);
  const isDrawingRef = React.useRef(false);

  // PDF State
  const [pdfDoc, setPdfDoc] = React.useState<PDFDocumentProxy | null>(null);
  const [pdfPageCount, setPdfPageCount] = React.useState(0);
  const [pdfPageNumber, setPdfPageNumber] = React.useState(1);
  const [pageInput, setPageInput] = React.useState("1");
  const [pdfError, setPdfError] = React.useState("");

  // Viewer State
  const [zoomPercent, setZoomPercent] = React.useState(DEFAULT_ZOOM);
  const [rotation, setRotation] = React.useState(0);
  const [expanded, setExpanded] = React.useState(false);
  const [autoFitEnabled, setAutoFitEnabled] = React.useState(true);

  // Annotation State
  const [annotateEnabled, setAnnotateEnabled] = React.useState(false);
  const [annotationTool, setAnnotationTool] = React.useState<AnnotationTool>("pen");
  const [annotationColor, setAnnotationColor] = React.useState(ANNOTATION_COLORS[0]);
  const [penSize, setPenSize] = React.useState(DEFAULT_PEN_SIZE);
  const [highlightSize, setHighlightSize] = React.useState(DEFAULT_HIGHLIGHT_SIZE);
  const [eraserSize, setEraserSize] = React.useState(DEFAULT_ERASER_SIZE);
  const [hasAnnotations, setHasAnnotations] = React.useState(false);

  // Search State
  const [searchText, setSearchText] = React.useState("");
  const [searchStatus, setSearchStatus] = React.useState("");

  // Utility: Decode base64 to bytes
  const decodeBase64ToBytes = React.useCallback((value: string): Uint8Array => {
    const compact = (value || "").replace(/\s+/g, "").replace(/-/g, "+").replace(/_/g, "/");
    if (!compact) {
      throw new Error("PDF data is empty.");
    }

    const padLength = compact.length % 4;
    const padded = padLength === 0 ? compact : `${compact}${"=".repeat(4 - padLength)}`;
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }

    return bytes;
  }, []);

  // Effect: Load PDF document
  React.useEffect(() => {
    if (!source || source.kind !== "pdf") {
      setPdfDoc(null);
      setPdfPageCount(0);
      setPdfPageNumber(1);
      setPageInput("1");
      setZoomPercent(DEFAULT_ZOOM);
      setRotation(0);
      setSearchStatus("");
      setPdfError("");
      setHasAnnotations(false);
      setAutoFitEnabled(true);
      return;
    }

    setHasAnnotations(false);
      setAutoFitEnabled(true);

    let active = true;
    const loadDocument = async () => {
      try {
        setPdfError("");
        const task = getDocument({
          data: decodeBase64ToBytes(source.base64),
          disableWorker: true
        } as unknown as Parameters<typeof getDocument>[0]);
        const documentProxy = await task.promise;
        if (!active) {
          await documentProxy.destroy();
          return;
        }

        if (!documentProxy.numPages || documentProxy.numPages < 1) {
          setPdfDoc(null);
          setPdfPageCount(0);
          setPdfError("PDF document has no pages.");
          return;
        }

        setPdfDoc(documentProxy);
        setPdfPageCount(documentProxy.numPages || 0);
        setPdfPageNumber(1);
        setPageInput("1");
      } catch (error) {
        setPdfDoc(null);
        setPdfPageCount(0);
        const detail = error instanceof Error ? error.message : "Unknown error";
        setPdfError(`PDF viewer unavailable. (${detail})`);
      }
    };

    void loadDocument();

    return () => {
      active = false;
    };
  }, [decodeBase64ToBytes, source]);

  // Effect: Render PDF page
  React.useEffect(() => {
    if (!pdfDoc || !pdfCanvasRef.current) {
      return;
    }

    let cancelled = false;
    const renderPage = async () => {
      try {
        // Cancel any in-flight render before starting a new one on the same canvas.
        if (pdfRenderTaskRef.current) {
          try {
            pdfRenderTaskRef.current.cancel();
          } catch {
            // Ignore cancellation errors.
          }
          pdfRenderTaskRef.current = null;
        }

        const page = await pdfDoc.getPage(pdfPageNumber);
        if (cancelled) {
          return;
        }

        const canvas = pdfCanvasRef.current;
        if (!canvas) {
          return;
        }

        const baseViewport = page.getViewport({ scale: 1, rotation });
        let effectiveZoom = zoomPercent;

        if (autoFitEnabled && frameRef.current) {
          const frameWidth = Math.max(frameRef.current.clientWidth - 24, 100);
          const fitZoom = Math.floor((frameWidth / baseViewport.width) * 100);
          effectiveZoom = Math.max(MIN_ZOOM, Math.min(DEFAULT_ZOOM, fitZoom));
          if (effectiveZoom !== zoomPercent) {
            setZoomPercent(effectiveZoom);
          }
        }

        const scale = effectiveZoom / 100;
        const viewport = page.getViewport({ scale, rotation });
        const context = canvas.getContext("2d");
        if (!context) {
          return;
        }

        const deviceScale = Math.max(window.devicePixelRatio || 1, 1);
        canvas.width = Math.floor(viewport.width * deviceScale);
        canvas.height = Math.floor(viewport.height * deviceScale);
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;

        context.setTransform(deviceScale, 0, 0, deviceScale, 0, 0);
        context.clearRect(0, 0, viewport.width, viewport.height);

        const renderTask = page.render({ canvasContext: context, viewport });
        pdfRenderTaskRef.current = renderTask as unknown as {
          cancel: () => void;
          promise: Promise<void>;
        };

        await renderTask.promise;

        if (pdfRenderTaskRef.current === (renderTask as unknown as { cancel: () => void; promise: Promise<void> })) {
          pdfRenderTaskRef.current = null;
        }

        const frame = frameRef.current;
        if (frame) {
          frame.scrollTop = 0;
        }
      } catch (error) {
        if (cancelled) {
          return;
        }

        const message = error instanceof Error ? error.message.toLowerCase() : "";
        if (message.includes("rendering cancelled") || message.includes("same canvas")) {
          return;
        }

        setPdfError("Unable to render selected PDF page.");
      }
    };

    void renderPage();

    return () => {
      cancelled = true;
      if (pdfRenderTaskRef.current) {
        try {
          pdfRenderTaskRef.current.cancel();
        } catch {
          // Ignore cancellation errors.
        }
        pdfRenderTaskRef.current = null;
      }
    };
  }, [autoFitEnabled, pdfDoc, pdfPageNumber, zoomPercent, rotation]);

  // Effect: Sync page input with page number
  React.useEffect(() => {
    setPageInput(String(pdfPageNumber));
  }, [pdfPageNumber]);

  // Effect: Resize annotation canvas
  const resizeCanvas = React.useCallback(() => {
    const frame = frameRef.current;
    const canvas = canvasRef.current;
    if (!frame || !canvas) {
      return;
    }

    const rect = frame.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) {
      return;
    }

    const deviceScale = Math.max(window.devicePixelRatio || 1, 1);
    const width = Math.floor(rect.width * deviceScale);
    const height = Math.floor(rect.height * deviceScale);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
      canvas.style.width = `${rect.width}px`;
      canvas.style.height = `${rect.height}px`;
      const context = canvas.getContext("2d");
      if (context) {
        context.setTransform(deviceScale, 0, 0, deviceScale, 0, 0);
        context.lineJoin = "round";
        context.lineCap = "round";
        context.lineWidth = penSize;
        context.strokeStyle = annotationColor;
      }
    }
  }, [penSize, annotationColor]);

  React.useEffect(() => {
    resizeCanvas();
    const onResize = () => resizeCanvas();
    window.addEventListener("resize", onResize);

    return () => {
      window.removeEventListener("resize", onResize);
    };
  }, [resizeCanvas, expanded, source?.objectUrl]);

  // PDF Navigation
  const goToPage = React.useCallback(
    (value: number) => {
      if (!pdfPageCount) {
        return;
      }
      const clamped = Math.max(1, Math.min(pdfPageCount, value));
      setPdfPageNumber(clamped);
    },
    [pdfPageCount]
  );

  // PDF Search
  const searchInPdf = React.useCallback(async () => {
    if (!pdfDoc || !searchText.trim()) {
      setSearchStatus("");
      return;
    }

    const term = searchText.trim().toLowerCase();
    const total = pdfDoc.numPages || 0;
    if (!total) {
      return;
    }

    setSearchStatus("Searching...");
    for (let step = 0; step < total; step += 1) {
      const pageNumber = ((pdfPageNumber - 1 + step) % total) + 1;
      const page = await pdfDoc.getPage(pageNumber);
      const textContent = await page.getTextContent();
      const text = (textContent.items || [])
        .map((item) => String((item as TextItem).str || ""))
        .join(" ")
        .toLowerCase();

      if (text.includes(term)) {
        setPdfPageNumber(pageNumber);
        setSearchStatus(`Found on page ${pageNumber}.`);
        return;
      }
    }

    setSearchStatus("No match found.");
  }, [pdfDoc, pdfPageNumber, searchText]);

  // Annotations: Apply stroke style
  const applyAnnotationStrokeStyle = React.useCallback(
    (context: CanvasRenderingContext2D) => {
      context.globalCompositeOperation = "source-over";
      context.globalAlpha = 1;

      if (annotationTool === "pen") {
        context.lineWidth = penSize;
        context.strokeStyle = annotationColor;
        return;
      }

      if (annotationTool === "highlighter") {
        context.lineWidth = highlightSize;
        context.strokeStyle = annotationColor;
        context.globalAlpha = 0.45;
        return;
      }

      context.lineWidth = eraserSize;
      context.globalCompositeOperation = "destination-out";
    },
    [annotationColor, annotationTool, eraserSize, highlightSize, penSize]
  );

  // Annotations: Get pointer position
  const getPoint = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return { x: 0, y: 0 };
    }

    const rect = canvas.getBoundingClientRect();
    return {
      x: event.clientX - rect.left,
      y: event.clientY - rect.top
    };
  };

  // Annotations: Pointer down
  const onPointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!annotateEnabled) {
      return;
    }

    const context = canvasRef.current?.getContext("2d");
    if (!context) {
      return;
    }

    applyAnnotationStrokeStyle(context);

    const point = getPoint(event);
    isDrawingRef.current = true;
    context.beginPath();
    context.moveTo(point.x, point.y);
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  // Annotations: Pointer move
  const onPointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!annotateEnabled || !isDrawingRef.current) {
      return;
    }

    const context = canvasRef.current?.getContext("2d");
    if (!context) {
      return;
    }

    applyAnnotationStrokeStyle(context);

    const point = getPoint(event);
    context.lineTo(point.x, point.y);
    context.stroke();
    setHasAnnotations(true);
  };

  // Annotations: Pointer up
  const onPointerUp = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!annotateEnabled) {
      return;
    }

    isDrawingRef.current = false;
    event.currentTarget.releasePointerCapture(event.pointerId);
  };

  // Annotations: Clear
  const clearAnnotations = () => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }

    const context = canvas.getContext("2d");
    if (!context) {
      return;
    }

    context.clearRect(0, 0, canvas.width, canvas.height);
    context.globalCompositeOperation = "source-over";
    context.globalAlpha = 1;
    setHasAnnotations(false);
      setAutoFitEnabled(true);
  };

  // Download file
  const downloadCurrentFile = React.useCallback(() => {
    if (!source) {
      return;
    }

    const href = source.objectUrl;
    if (!href) {
      setPdfError("No file available for download.");
      return;
    }

    try {
      const link = document.createElement("a");
      link.href = href;
      link.download = (source.fileName || "document").trim() || "document";
      link.rel = "noopener";
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch (error) {
      setPdfError("Unable to download file.");
    }
  }, [source]);

  const handleAttach = React.useCallback(() => {
    if (!source) {
      onAttach();
      return;
    }

    // If user annotated a PDF page, attach the rendered page with marks as an image.
    if (source.kind === "pdf" && hasAnnotations && pdfCanvasRef.current) {
      try {
        const mergedCanvas = document.createElement("canvas");
        mergedCanvas.width = pdfCanvasRef.current.width;
        mergedCanvas.height = pdfCanvasRef.current.height;
        const mergedContext = mergedCanvas.getContext("2d");

        if (mergedContext) {
          mergedContext.drawImage(pdfCanvasRef.current, 0, 0, mergedCanvas.width, mergedCanvas.height);

          if (canvasRef.current) {
            mergedContext.drawImage(canvasRef.current, 0, 0, mergedCanvas.width, mergedCanvas.height);
          }

          const dataUrl = mergedCanvas.toDataURL("image/png");
          const base64 = (dataUrl.split(",")[1] || "").trim();
          const fileBase = (source.fileName || "document").replace(/\.[^.]+$/, "");
          if (base64) {
            onAttach({
              fileName: `${fileBase}-annotated-page-${pdfPageNumber}.png`,
              mimeType: "image/png",
              contentBase64: base64
            });
            return;
          }
        }
      } catch {
        // Fallback to original source if merged image generation fails.
      }
    }

    onAttach({
      fileName: source.fileName,
      mimeType: source.mimeType,
      contentBase64: source.base64
    });
  }, [hasAnnotations, onAttach, pdfPageNumber, source]);

  return (
    <div className={`doc-viewer ${expanded ? "expanded" : ""}`}>
      <div className="doc-viewer-toolbar">
        {!viewOnly && (
          <>
            <button type="button" className="doc-viewer-btn attach" onClick={handleAttach}>
              Attach
            </button>
            {showAnnotations && (
              <>
                <button
                  type="button"
                  className="doc-viewer-btn annotate"
                  onClick={() => setAnnotateEnabled((value) => !value)}
                >
                  {annotateEnabled ? "Annotating" : "Annotate"}
                </button>
                <button type="button" className="doc-viewer-btn clear" onClick={clearAnnotations}>
                  Clear Marks
                </button>
              </>
            )}
            {hasAnnotations && (
              <button
                type="button"
                className="doc-viewer-btn download"
                onClick={downloadCurrentFile}
                disabled={!source || source.kind === "unsupported"}
              >
                Download
              </button>
            )}
          </>
        )}
        <button
          type="button"
          className="doc-viewer-btn expand"
          onClick={() => setExpanded((value) => !value)}
        >
          {expanded ? "Collapse" : "Expand"}
        </button>
        <button type="button" className="doc-viewer-btn close" onClick={onClose}>
          Close
        </button>
      </div>

      {annotateEnabled && !viewOnly && showAnnotations && (
        <div className="doc-viewer-annotate-tools">
          <button
            type="button"
            className={`doc-viewer-annotate-btn ${annotationTool === "pen" ? "active" : ""}`}
            onClick={() => setAnnotationTool("pen")}
            title="Pen"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 20l-8 0" />
              <path d="M14 4l6 6" />
              <path d="M4 20l3-8 9-9 5 5-9 9z" />
            </svg>
          </button>
          <select
            className="doc-viewer-annotate-select"
            value={penSize}
            onChange={(event) => setPenSize(Number.parseInt(event.target.value, 10) || 3)}
            title="Pen size"
          >
            <option value="2">2</option>
            <option value="3">3</option>
            <option value="5">5</option>
            <option value="7">7</option>
          </select>

          <button
            type="button"
            className={`doc-viewer-annotate-btn ${annotationTool === "highlighter" ? "active" : ""}`}
            onClick={() => setAnnotationTool("highlighter")}
            title="Highlighter"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M3 17h10" />
              <path d="M14 4l6 6" />
              <path d="M5 17l1-5 9-9 5 5-9 9z" />
            </svg>
          </button>
          <select
            className="doc-viewer-annotate-select"
            value={highlightSize}
            onChange={(event) => setHighlightSize(Number.parseInt(event.target.value, 10) || 14)}
            title="Highlighter size"
          >
            <option value="10">10</option>
            <option value="14">14</option>
            <option value="18">18</option>
            <option value="24">24</option>
          </select>

          <button
            type="button"
            className={`doc-viewer-annotate-btn ${annotationTool === "eraser" ? "active" : ""}`}
            onClick={() => setAnnotationTool("eraser")}
            title="Eraser"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M7 16l7-7 5 5-7 7H7z" />
              <path d="M3 21h18" />
            </svg>
          </button>
          <select
            className="doc-viewer-annotate-select"
            value={eraserSize}
            onChange={(event) => setEraserSize(Number.parseInt(event.target.value, 10) || 20)}
            title="Eraser size"
          >
            <option value="10">10</option>
            <option value="16">16</option>
            <option value="20">20</option>
            <option value="28">28</option>
          </select>

          <div className="doc-viewer-color-palette" role="group" aria-label="Annotation color">
            {ANNOTATION_COLORS.map((color) => (
              <button
                key={color}
                type="button"
                className={`doc-viewer-color-dot ${annotationColor === color ? "active" : ""}`}
                style={{ backgroundColor: color }}
                onClick={() => setAnnotationColor(color)}
                title={`Color ${color}`}
              />
            ))}
          </div>
        </div>
      )}

      <div className="doc-viewer-menu">
        <button
          type="button"
          className="doc-viewer-menu-btn"
          onClick={() => {
            setAutoFitEnabled(false);
            setZoomPercent((value) => Math.max(MIN_ZOOM, value - ZOOM_STEP));
          }}
          title="Zoom out"
          disabled={source?.kind !== "pdf"}
        >
          -
        </button>
        <div className="doc-viewer-menu-text">{zoomPercent}%</div>
        <button
          type="button"
          className="doc-viewer-menu-btn"
          onClick={() => {
            setAutoFitEnabled(false);
            setZoomPercent((value) => Math.min(MAX_ZOOM, value + ZOOM_STEP));
          }}
          title="Zoom in"
          disabled={source?.kind !== "pdf"}
        >
          +
        </button>

        {!viewOnly && (
          <>
            <button
              type="button"
              className="doc-viewer-menu-btn"
              onClick={() => goToPage(pdfPageNumber - 1)}
              title="Previous page"
              disabled={source?.kind !== "pdf"}
            >
              {"<"}
            </button>
            <input
              className="doc-viewer-page-input"
              value={pageInput}
              onChange={(event) => setPageInput(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  const value = Number.parseInt(pageInput, 10);
                  if (Number.isFinite(value)) {
                    goToPage(value);
                  }
                }
              }}
              disabled={source?.kind !== "pdf"}
              title="Enter page number"
            />
            <div className="doc-viewer-menu-text">/ {pdfPageCount || 0}</div>
          </>
        )}
        {!viewOnly && (
          <button
            type="button"
            className="doc-viewer-menu-btn"
            onClick={() => goToPage(pdfPageNumber + 1)}
            title="Next page"
            disabled={source?.kind !== "pdf"}
          >
            {">"}
          </button>
        )}

        {!viewOnly && (
          <>
            <input
              className="doc-viewer-search-input"
              placeholder="Search text"
              value={searchText}
              onChange={(event) => setSearchText(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  void searchInPdf();
                }
              }}
              disabled={source?.kind !== "pdf"}
            />
            <button
              type="button"
              className="doc-viewer-menu-btn"
              onClick={() => void searchInPdf()}
              title="Search"
              disabled={source?.kind !== "pdf"}
            >
              Find
            </button>
          </>
        )}

        <button
          type="button"
          className="doc-viewer-menu-btn"
          onClick={() => setRotation((value) => (value + 90) % 360)}
          title="Rotate"
          disabled={source?.kind !== "pdf" && source?.kind !== "image"}
        >
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M20 8V3h-5" />
            <path d="M4 16a8 8 0 0 0 13.9 4.8" />
            <path d="M20 8a8 8 0 0 0-13.9-4.8" />
            <path d="M9 12v7" />
            <path d="M7 17l2 2 2-2" />
          </svg>
        </button>
      </div>

      {(searchStatus || pdfError) && <div className="doc-viewer-menu-status">{pdfError || searchStatus}</div>}

      <div ref={frameRef} className="doc-viewer-frame">
        {!source ? (
          <div className="doc-viewer-empty">No file loaded.</div>
        ) : source.kind === "pdf" && !pdfError && pdfDoc && pdfPageCount > 0 ? (
          <div className="doc-viewer-canvas-wrap">
            <canvas ref={pdfCanvasRef} className="doc-viewer-pdf-canvas" />
          </div>
        ) : source.kind === "pdf" ? (
          <div className="doc-viewer-empty">
            {pdfError || "Unable to render PDF in this viewer."}
          </div>
        ) : source.kind === "image" ? (
          <img
            alt={source.fileName}
            className="doc-viewer-image"
            src={source.objectUrl}
            style={{ transform: `rotate(${rotation}deg)` }}
          />
        ) : (
          <div className="doc-viewer-empty">
            This file type is not supported in viewer. Word/Excel files are intentionally not supported.
          </div>
        )}

        <canvas
          ref={canvasRef}
          className={`doc-viewer-annotation ${annotateEnabled ? "enabled" : ""}`}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        />
      </div>
    </div>
  );
};




