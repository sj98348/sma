import * as React from "react";
import { Spinner, SpinnerSize, TextField } from "@fluentui/react";
import { IInputs } from "../../generated/ManifestTypes";
import { DocumentViewer } from "../viewer/DocumentViewer";
import {
  DocumentViewerService,
  ViewerDocumentSource
} from "../../services/viewer/DocumentViewerService";
import {
  CogniteFileItem,
  CogniteSelectionMode,
  NotificationService
} from "../../services/dataverse/NotificationService";

interface Props {
  context?: ComponentFramework.Context<IInputs>;
  initialBase64Input?: string;
  functionalLocationValue?: string;
  equipmentNumberValue?: string;
  headerSubtitle?: string;
  onBack: () => void;
  onHome: () => void;
  viewOnly?: boolean;
  /** Passed from PCF EnableAnnotations property. When false, Annotate/Clear Marks hidden in viewer. */
  showAnnotations?: boolean;
}

interface LocationContext {
  flocCode?: string;
  flocName?: string;
  equipmentNumber?: string;
  equipmentName?: string;
  _msdyn_functionallocation_value?: string;
  ngmm_equipmentnumber?: string;
}

interface StoredAttachmentDraft {
  id: string;
  sourceId?: string;
  fileName: string;
  mimeType: string;
  contentBase64: string;
}

interface StoredAttachmentState {
  operationSignature: string;
  attachments: StoredAttachmentDraft[];
}

const ATTACHMENT_TEMP_STORAGE_KEY = "smartNotificationAttachmentTempState";

export const DocumentPreviewTab = ({
  context,
  initialBase64Input,
  functionalLocationValue,
  equipmentNumberValue,
  headerSubtitle,
  onBack,
  onHome,
  viewOnly = false,
  showAnnotations = true
}: Props) => {
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);
  const [previewSource, setPreviewSource] = React.useState<ViewerDocumentSource | null>(null);
  const [statusMessage, setStatusMessage] = React.useState("");
  const [location, setLocation] = React.useState<LocationContext | null>(null);
  const [isPreviewLoading, setIsPreviewLoading] = React.useState(false);
  const [isCogniteLoading, setIsCogniteLoading] = React.useState(false);
  const [cogniteFiles, setCogniteFiles] = React.useState<CogniteFileItem[]>([]);
  const [cogniteSelectionMode, setCogniteSelectionMode] = React.useState<CogniteSelectionMode>("floc");
  const [cogniteCategoryFilter, setCogniteCategoryFilter] = React.useState("");
  const [cogniteSubCategoryFilter, setCogniteSubCategoryFilter] = React.useState("");
  const [cogniteTextFilter, setCogniteTextFilter] = React.useState("");

  React.useEffect(() => {
    const stored = sessionStorage.getItem("pdfViewerLocation");
    if (stored) {
      try {
        setLocation(JSON.parse(stored));
      } catch {
        // Ignore parse errors
      }
    }
  }, []);

  const getLocationDisplay = React.useCallback((): string => {
    const fromPropsFloc = (functionalLocationValue || "").trim();
    if (fromPropsFloc) {
      return fromPropsFloc;
    }

    const fromPropsEquipment = (equipmentNumberValue || "").trim();
    if (fromPropsEquipment) {
      return fromPropsEquipment;
    }

    if (!location) {
      return "Document";
    }

    const flocRaw = (location._msdyn_functionallocation_value || location.flocCode || "").trim();
    if (flocRaw) {
      return location.flocName || flocRaw;
    }

    const equipmentRaw = (location.ngmm_equipmentnumber || location.equipmentNumber || "").trim();
    if (equipmentRaw) {
      return location.equipmentName || equipmentRaw;
    }

    return "Document";
  }, [equipmentNumberValue, functionalLocationValue, location]);

  const pageSubtitle = (headerSubtitle || "").trim() || location?.flocName || "Set Location";
  const cogniteFlocInput = React.useMemo(() => {
    return (
      (functionalLocationValue || "").trim() ||
      (location?._msdyn_functionallocation_value || location?.flocCode || location?.flocName || "").trim()
    );
  }, [functionalLocationValue, location]);

  const cogniteEquipmentInput = React.useMemo(() => {
    return (
      (equipmentNumberValue || "").trim() ||
      (location?.ngmm_equipmentnumber || location?.equipmentNumber || "").trim()
    );
  }, [equipmentNumberValue, location]);

  const cogniteSelectionInput =
    cogniteSelectionMode === "equipment" ? cogniteEquipmentInput : cogniteFlocInput;

  const cogniteSelectionDisplay = cogniteSelectionInput || "No identifier available";

  React.useEffect(() => {
    return () => {
      DocumentViewerService.revokeObjectUrl(previewSource?.objectUrl);
    };
  }, [previewSource?.objectUrl]);

  const onFileSelected = React.useCallback(async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";

    if (!file) {
      return;
    }

    try {
      const source = await DocumentViewerService.createSourceFromFile(file);
      setPreviewSource((current) => {
        DocumentViewerService.revokeObjectUrl(current?.objectUrl);
        return source;
      });
      setStatusMessage("");
    } catch (error) {
      setPreviewSource((current) => {
        DocumentViewerService.revokeObjectUrl(current?.objectUrl);
        return null;
      });
      setStatusMessage(error instanceof Error ? error.message : "Unable to load selected file.");
    }
  }, []);

  React.useEffect(() => {
    const seeded = (initialBase64Input || "").trim();
    if (!seeded) {
      return;
    }

    try {
      const source = DocumentViewerService.createSourceFromBase64(seeded, {
        fileName: "flow-base64.pdf",
        mimeType: "application/pdf"
      });
      setPreviewSource((current) => {
        DocumentViewerService.revokeObjectUrl(current?.objectUrl);
        return source;
      });
      setStatusMessage("");
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : "Unable to load base64 from Upload Attachment View.");
    }
  }, [initialBase64Input]);

  const formatCreatedOn = React.useCallback((rawDate: string) => {
    if (!rawDate) {
      return "";
    }

    const parsed = new Date(rawDate);
    if (Number.isNaN(parsed.getTime())) {
      return "";
    }

    return parsed.toLocaleString(undefined, {
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit"
    });
  }, []);

  const normalizeBase64 = React.useCallback((value: string): string => {
    const trimmed = (value || "").trim().replace(/^"|"$/g, "");
    if (!trimmed) {
      return "";
    }

    const unescaped = trimmed
      .replace(/\\\//g, "/")
      .replace(/\\r|\\n|\\t/g, "")
      .trim();
    if (!unescaped) {
      return "";
    }

    const dataPrefix = unescaped.match(/^data:[^;]+;base64,(.+)$/i);
    const raw = dataPrefix?.[1] ? dataPrefix[1] : unescaped;
    const withoutWhitespace = raw.replace(/\s+/g, "").replace(/-/g, "+").replace(/_/g, "/");
    if (!withoutWhitespace) {
      return "";
    }

    const padLength = withoutWhitespace.length % 4;
    return padLength === 0 ? withoutWhitespace : `${withoutWhitespace}${"=".repeat(4 - padLength)}`;
  }, []);

  const loadCogniteFiles = React.useCallback(async () => {
    if (!context) {
      setCogniteFiles([]);
      return;
    }

    if (!cogniteSelectionInput) {
      setCogniteFiles([]);
      setStatusMessage(
        cogniteSelectionMode === "equipment"
          ? "Equipment value is not available to load Cognite files."
          : "FLOC value is not available to load Cognite files."
      );
      return;
    }

    try {
      setIsCogniteLoading(true);
      setStatusMessage("");
      const files = await NotificationService.getCogniteFiles(
        context,
        cogniteSelectionMode,
        cogniteSelectionInput,
        200
      );
      setCogniteFiles(files);
      if (files.length === 0) {
        setStatusMessage("No files found.");
      }
    } catch {
      setCogniteFiles([]);
      setStatusMessage("Unable to load Cognite files.");
    } finally {
      setIsCogniteLoading(false);
    }
  }, [cogniteSelectionInput, cogniteSelectionMode, context]);

  React.useEffect(() => {
    if (!viewOnly) {
      return;
    }

    void loadCogniteFiles();
  }, [loadCogniteFiles, viewOnly]);

  const cogniteCategories = React.useMemo(() => {
    const unique = new Set<string>();
    for (const row of cogniteFiles) {
      if (row.category) {
        unique.add(row.category);
      }
    }

    return Array.from(unique.values()).sort((a, b) => a.localeCompare(b));
  }, [cogniteFiles]);

  const cogniteSubCategories = React.useMemo(() => {
    const unique = new Set<string>();
    for (const row of cogniteFiles) {
      if (cogniteCategoryFilter && row.category !== cogniteCategoryFilter) {
        continue;
      }

      if (row.subCategory) {
        unique.add(row.subCategory);
      }
    }

    return Array.from(unique.values()).sort((a, b) => a.localeCompare(b));
  }, [cogniteCategoryFilter, cogniteFiles]);

  const filteredCogniteFiles = React.useMemo(() => {
    const text = cogniteTextFilter.trim().toLowerCase();
    return cogniteFiles.filter((row) => {
      if (cogniteCategoryFilter && row.category !== cogniteCategoryFilter) {
        return false;
      }

      if (cogniteSubCategoryFilter && row.subCategory !== cogniteSubCategoryFilter) {
        return false;
      }

      if (!text) {
        return true;
      }

      return (
        row.name.toLowerCase().includes(text) ||
        row.description.toLowerCase().includes(text) ||
        row.category.toLowerCase().includes(text) ||
        row.subCategory.toLowerCase().includes(text)
      );
    });
  }, [cogniteCategoryFilter, cogniteFiles, cogniteSubCategoryFilter, cogniteTextFilter]);

  const onCogniteSelectionModeChanged = React.useCallback((mode: CogniteSelectionMode) => {
    setCogniteSelectionMode(mode);
    setCogniteCategoryFilter("");
    setCogniteSubCategoryFilter("");
    setCogniteTextFilter("");
    setStatusMessage("");
    setPreviewSource((current) => {
      DocumentViewerService.revokeObjectUrl(current?.objectUrl);
      return null;
    });
  }, []);

  const closePreview = React.useCallback(() => {
    setPreviewSource((current) => {
      DocumentViewerService.revokeObjectUrl(current?.objectUrl);
      return null;
    });
  }, []);

  const viewCogniteFile = React.useCallback(async (file: CogniteFileItem) => {
    if (!context) {
      return;
    }

    try {
      setIsPreviewLoading(true);
      setStatusMessage("");

      const contentBase64 = file.sourceId
        ? await NotificationService.getCogniteFileContentBase64(context, file.sourceId)
        : "";

      const normalizedBase64 = normalizeBase64(contentBase64);
      if (normalizedBase64) {
        try {
          const source = DocumentViewerService.createSourceFromBase64(normalizedBase64, {
            fileName: file.name || "cognite-document.pdf",
            mimeType: file.mimeType || "application/pdf"
          });

          setPreviewSource((current) => {
            DocumentViewerService.revokeObjectUrl(current?.objectUrl);
            return source;
          });
          return;
        } catch {
          const dataUrl = `data:${file.mimeType || "application/octet-stream"};base64,${normalizedBase64}`;
          window.open(dataUrl, "_blank", "noopener,noreferrer");
          return;
        }
      }

      if (file.fileUrl) {
        window.open(file.fileUrl, "_blank", "noopener,noreferrer");
        setStatusMessage("Document opened in a new tab because preview content was unavailable.");
        return;
      }

      setStatusMessage("File content is not available for preview from Cognite.");
    } catch {
      setStatusMessage("Unable to load document preview.");
    } finally {
      setIsPreviewLoading(false);
    }
  }, [context, normalizeBase64]);

  const handleAttach = React.useCallback(
    (attachment?: { fileName: string; mimeType: string; contentBase64: string }) => {
      const picked = attachment || (previewSource
        ? {
            fileName: previewSource.fileName || "document.pdf",
            mimeType: previewSource.mimeType || "application/octet-stream",
            contentBase64: previewSource.base64 || ""
          }
        : undefined);

      if (!picked?.contentBase64) {
        setStatusMessage("No file available to attach.");
        return;
      }

      try {
        const rawState = sessionStorage.getItem(ATTACHMENT_TEMP_STORAGE_KEY);
        const parsed = rawState ? (JSON.parse(rawState) as StoredAttachmentState) : null;
        const operationSignature = (parsed?.operationSignature || "").trim();

        if (!operationSignature) {
          setStatusMessage("Attachment could not be linked to Create Notification state.");
          onBack();
          return;
        }

        const nextDraft: StoredAttachmentDraft = {
          id: `preview-${Date.now()}-${Math.random().toString(36).slice(2)}`,
          fileName: picked.fileName,
          mimeType: picked.mimeType,
          contentBase64: picked.contentBase64
        };

        const nextState: StoredAttachmentState = {
          operationSignature,
          attachments: [...(parsed?.attachments || []), nextDraft]
        };

        sessionStorage.setItem(ATTACHMENT_TEMP_STORAGE_KEY, JSON.stringify(nextState));
      } catch {
        // Ignore storage parse errors and continue navigation.
      }

      onBack();
    },
    [onBack, previewSource]
  );

  return (
    <div className="pcf-page pdf-test-page">
      <div className="pcf-header">
        <button className="pcf-header-button back" onClick={() => onBack()} title="Back">
          {"<"}
        </button>
        <div className="pcf-header-content">
          <div className="pcf-header-title">{viewOnly ? "More Info" : "Upload an attachment"}</div>
          <div className="pcf-header-subtitle">{viewOnly ? pageSubtitle : getLocationDisplay()}</div>
        </div>
        <button className="pcf-header-button home" onClick={() => onHome()} title="Home">
          <svg
            width="34"
            height="34"
            viewBox="0 0 24 24"
            fill="none"
            stroke="white"
            strokeWidth="2.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M3 10.5L12 3l9 7.5" />
            <path d="M5 9.5V21h5v-6h4v6h5V9.5" />
          </svg>
        </button>
      </div>

      <div className="pcf-content pdf-test-content">
        <div className="pdf-test-screen">
          {!viewOnly && (
            <input
              ref={fileInputRef}
              type="file"
              accept="application/pdf,image/*,.pdf,.jpg,.jpeg,.png,.gif,.bmp,.webp,.tif,.tiff"
              onChange={onFileSelected}
              style={{ display: "none" }}
            />
          )}

          {viewOnly ? (
            <div className="create-cognite-browser-wrap">
              <div className="equipment-title-card">
                <div>Cognite Documents:</div>
                <div className="equipment-title-value">{cogniteSelectionDisplay}</div>
              </div>

              {statusMessage && <div className="pdf-test-status">{statusMessage}</div>}

              <div className="create-cognite-search-row" role="radiogroup" aria-label="Cognite source mode">
                <TextField
                  placeholder="Filter By Text"
                  value={cogniteTextFilter}
                  onChange={(_event, value) => setCogniteTextFilter(value || "")}
                />
                <label className="create-cognite-mode-option">
                  <input
                    type="radio"
                    name="documentPreviewCogniteSelectionMode"
                    checked={cogniteSelectionMode === "floc"}
                    onChange={() => onCogniteSelectionModeChanged("floc")}
                  />
                  <span>FLOC</span>
                </label>
                <label className="create-cognite-mode-option">
                  <input
                    type="radio"
                    name="documentPreviewCogniteSelectionMode"
                    checked={cogniteSelectionMode === "equipment"}
                    onChange={() => onCogniteSelectionModeChanged("equipment")}
                  />
                  <span>Equipment</span>
                </label>
              </div>

              <div className="document-preview-cognite-filters">
                <select
                  value={cogniteCategoryFilter}
                  onChange={(event) => {
                    setCogniteCategoryFilter(event.target.value);
                    setCogniteSubCategoryFilter("");
                  }}
                >
                  <option value="">File Category</option>
                  {cogniteCategories.map((category) => (
                    <option key={category} value={category}>
                      {category}
                    </option>
                  ))}
                </select>
                <select
                  value={cogniteSubCategoryFilter}
                  onChange={(event) => setCogniteSubCategoryFilter(event.target.value)}
                >
                  <option value="">File Sub-Category</option>
                  {cogniteSubCategories.map((subCategory) => (
                    <option key={subCategory} value={subCategory}>
                      {subCategory}
                    </option>
                  ))}
                </select>
              </div>

              <div className="create-cognite-list">
                {isCogniteLoading ? (
                  <div className="create-attachment-empty">Loading Cognite files...</div>
                ) : filteredCogniteFiles.length === 0 ? (
                  <div className="create-attachment-empty">No files found.</div>
                ) : (
                  filteredCogniteFiles.map((file) => (
                    <div key={file.id} className="create-cognite-item">
                      <div className="create-cognite-item-main">
                        <div className="create-cognite-item-title">{file.name}</div>
                        <div className="create-cognite-item-subtitle">{file.subCategory || file.description || "-"}</div>
                        <div className="create-cognite-item-meta">Source ID: {file.sourceId || "-"}</div>
                        <div className="create-cognite-item-meta">Created On: {formatCreatedOn(file.createdOn) || "-"}</div>
                      </div>
                      <div className="create-cognite-item-actions">
                        <button
                          type="button"
                          className="doc-viewer-btn expand"
                          onClick={() => void viewCogniteFile(file)}
                          disabled={!file.sourceId && !file.fileUrl}
                        >
                          View
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>

              {(isPreviewLoading || previewSource) && (
                <div className="pdf-test-panel">
                  {isPreviewLoading && (
                    <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 0" }}>
                      <Spinner size={SpinnerSize.small} />
                      <span style={{ fontSize: 13, color: "#445763" }}>Loading document...</span>
                    </div>
                  )}
                  {previewSource && (
                    <DocumentViewer
                      source={previewSource}
                      onAttach={() => undefined}
                      onClose={closePreview}
                      viewOnly={true}
                      showAnnotations={false}
                    />
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="pdf-test-panel">
              {isPreviewLoading && (
                <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 0" }}>
                  <Spinner size={SpinnerSize.small} />
                  <span style={{ fontSize: 13, color: "#445763" }}>Loading document...</span>
                </div>
              )}
              {statusMessage && <div className="pdf-test-status">{statusMessage}</div>}
              <DocumentViewer
                source={previewSource}
                onAttach={handleAttach}
                onClose={() => onBack()}
                viewOnly={false}
                showAnnotations={showAnnotations}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
};


