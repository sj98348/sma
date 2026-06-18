import * as React from "react";
import { DefaultButton, PrimaryButton, TextField } from "@fluentui/react";
import { IInputs } from "../../generated/ManifestTypes";
import { EquipmentItem } from "../../models/EquipmentModels";
import { SelectedLocation } from "../../models/LocationModels";
import {
	CogniteFileItem,
	CogniteSelectionMode,
	NotificationAttachmentInput,
	NotificationFormData,
	NotificationOpenSummary,
	NotificationService
} from "../../services/dataverse/NotificationService";
import {
	NotificationOptionsService,
	NotificationSelectOption
} from "../../services/dataverse/NotificationOptionsService";
import { DocumentViewer } from "../viewer/DocumentViewer";
import {
	DocumentViewerService,
	ViewerDocumentSource
} from "../../services/viewer/DocumentViewerService";

interface Props {
	context: ComponentFramework.Context<IInputs>;
	equipment: EquipmentItem | null;
	selectedLocation: SelectedLocation;
	onBack: () => void;
	onHome: () => void;
	onOpenDocumentPreview?: (base64: string) => void;
}

interface LocalAttachment extends NotificationAttachmentInput {
	id: string;
	sourceId?: string;
	objectUrl?: string;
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

const firstNoticedOptions = ["Today", "Yesterday", "Within 1 Week", "> 1 Week Ago"];
const yesNoOptions: ("Yes" | "No")[] = ["Yes", "No"];
const CARD_NAMES = {
	EQUIPMENT_PREP: "Equipment Prep",
	TAR_REQUIRED: "TAR Required",
	LONG_TERM_SHUTDOWN: "Long Term Shutdown Required",
	REGULATORY: "Regulatory",
	MAINTENANCE_ACTIVITY_TYPE: "Maintenance Activity Type",
	SAFETY_RELATED: "Safety Related",
	ENVIRONMENT_RELATED: "Environment Related",
	EQUIPMENT_CATEGORY: "Equipment Category"
} as const;

const DATAVERSE_FIELD_HINTS: { label: string; tokens: string[] }[] = [
	{
		label: "Notification Type",
		tokens: ["ngmm_notificationtypecode", "notificationtype", "typecode"]
	},
	{
		label: "Environment Related",
		tokens: ["ngmm_environmentalid", "environmentalid", "environment"]
	},
	{
		label: "Safety/Process Safety Related",
		tokens: ["ngmm_safetyid", "safetyid", "safety"]
	},
	{
		label: "Equipment Category",
		tokens: ["ngmm_equipmentcategoryid", "equipmentcategoryid"]
	},
	{
		label: "Maintenance Activity Type",
		tokens: ["ngmm_maintenanceactivitytypeid", "maintenanceactivitytypeid"]
	},
	{
		label: "Required Date",
		tokens: ["ngmm_requiredenddate", "ngmm_requiredstartdate", "requireddate"]
	}
];

const normalizeErrorText = (value: string) => value.replace(/\s+/g, " ").trim();

const extractDataverseErrorMessage = (error: unknown): string => {
	if (error instanceof Error && error.message) {
		return normalizeErrorText(error.message);
	}

	if (typeof error === "string") {
		return normalizeErrorText(error);
	}

	if (error && typeof error === "object") {
		const maybeMessage = (error as { message?: unknown }).message;
		if (typeof maybeMessage === "string") {
			return normalizeErrorText(maybeMessage);
		}

		const maybeError = (error as { error?: { message?: unknown } }).error;
		if (maybeError && typeof maybeError.message === "string") {
			return normalizeErrorText(maybeError.message);
		}
	}

	return "Unknown Dataverse error.";
};

const mapCreateNotificationError = (error: unknown): string => {
	const rawMessage = extractDataverseErrorMessage(error);
	const normalizedMessage = normalizeErrorText(rawMessage);
	const lowerMessage = normalizedMessage.toLowerCase();

	for (const fieldHint of DATAVERSE_FIELD_HINTS) {
		if (fieldHint.tokens.some((token) => lowerMessage.includes(token))) {
			if (lowerMessage.includes("edm.int32") || lowerMessage.includes("cannot convert the literal")) {
				return `Failed to create notification: ${fieldHint.label} value is not valid for Dataverse option type.`;
			}

			if (lowerMessage.includes("lookup") || lowerMessage.includes("@odata.bind")) {
				return `Failed to create notification: ${fieldHint.label} is not a valid Dataverse reference.`;
			}

			return `Failed to create notification: ${fieldHint.label} has an invalid value.`;
		}
	}

	if (lowerMessage.includes("edm.int32") || lowerMessage.includes("cannot convert the literal")) {
		return "Failed to create notification: one option-set field has text instead of a numeric Dataverse value.";
	}

	if (lowerMessage.includes("undeclared property") || lowerMessage.includes("does not exist")) {
		return "Failed to create notification: payload contains a field not present in Dataverse schema.";
	}

	if (lowerMessage.includes("required") && lowerMessage.includes("property")) {
		return "Failed to create notification: a required Dataverse field is missing.";
	}

	return `Failed to create notification: ${normalizedMessage}`;
};

const DEFAULT_NOTIFICATION_TYPE_OPTIONS: NotificationSelectOption[] = [
	{ value: "CR - Maintenance Request", label: "CR - Maintenance Request" },
	{ value: "NF - No Fail Notification", label: "NF - No Fail Notification" }
];

const DEFAULT_EQUIPMENT_PREP_OPTIONS: NotificationSelectOption[] = [
	{ value: "Vacuum Truck", label: "Vacuum Truck" },
	{ value: "Scaffolding", label: "Scaffolding" },
	{ value: "Insulators", label: "Insulators" },
	{ value: "Other", label: "Other" }
];

export const CreateNotification = ({
	context,
	equipment,
	selectedLocation,
	onBack,
	onHome,
	onOpenDocumentPreview
}: Props) => {
	const [notificationInput, setNotificationInput] = React.useState<NotificationFormData>({
		shortDescription: "",
		longDescription: "",
		firstNoticed: "",
		notificationType: "",
		equipmentPrep: [],
		otherEquipmentPrep: "",
		tarRequired: "No",
		longTermShutdown: "No",
		regulatory: "No",
		safetyImpact: "",
		environmentImpact: "",
		equipmentCategory: "",
		maintenanceActivityType: "",
		requiredDate: ""
	});
	const [showExtendedQuestions, setShowExtendedQuestions] = React.useState(false);
	const [showMaintenanceActivityType, setShowMaintenanceActivityType] = React.useState(false);
	const [isSubmitting, setIsSubmitting] = React.useState(false);
	const [statusMessage, setStatusMessage] = React.useState("");
	const [openNotificationCount, setOpenNotificationCount] = React.useState(0);
	const [openNotificationDetails, setOpenNotificationDetails] = React.useState<NotificationOpenSummary[]>([]);
	const [isCountLoading, setIsCountLoading] = React.useState(false);
	const [showSuccessScreen, setShowSuccessScreen] = React.useState(false);
	const [successMessage, setSuccessMessage] = React.useState("Your notification has been created.");
	const [attachments, setAttachments] = React.useState<LocalAttachment[]>([]);
	const [activePdfPreview, setActivePdfPreview] = React.useState("");
	const [activeCognitePreview, setActiveCognitePreview] = React.useState<ViewerDocumentSource | null>(null);
	const [isPdfPreviewExpanded, setIsPdfPreviewExpanded] = React.useState(false);
	const [showAttachmentModal, setShowAttachmentModal] = React.useState(false);
	const [showCogniteFiles, setShowCogniteFiles] = React.useState(false);
	const [isCogniteLoading, setIsCogniteLoading] = React.useState(false);
	const [cogniteFiles, setCogniteFiles] = React.useState<CogniteFileItem[]>([]);
	const [cogniteSelectionMode, setCogniteSelectionMode] = React.useState<CogniteSelectionMode>("floc");
	const [cogniteCategoryFilter, setCogniteCategoryFilter] = React.useState("");
	const [cogniteSubCategoryFilter, setCogniteSubCategoryFilter] = React.useState("");
	const [cogniteTextFilter, setCogniteTextFilter] = React.useState("");
	const [notificationTypeOptions, setNotificationTypeOptions] = React.useState<
		NotificationSelectOption[]
	>(DEFAULT_NOTIFICATION_TYPE_OPTIONS);
	const [equipmentPrepOptions, setEquipmentPrepOptions] = React.useState<NotificationSelectOption[]>(
		DEFAULT_EQUIPMENT_PREP_OPTIONS
	);
	const [maintenanceActivityTypeOptions, setMaintenanceActivityTypeOptions] = React.useState<
		NotificationSelectOption[]
	>([]);
	const [safetyOptions, setSafetyOptions] = React.useState<NotificationSelectOption[]>([]);
	const [environmentOptions, setEnvironmentOptions] = React.useState<NotificationSelectOption[]>([]);
	const [equipmentCategoryOptions, setEquipmentCategoryOptions] = React.useState<
		NotificationSelectOption[]
	>([]);
	const [cardModes, setCardModes] = React.useState<Record<string, "default" | "hide" | "required">>(
		{}
	);
	const attachmentInputRef = React.useRef<HTMLInputElement | null>(null);
	const attachmentsRef = React.useRef<LocalAttachment[]>([]);
	const previewObjectUrlRef = React.useRef("");
	const operationSignatureRef = React.useRef("");

	const operationSignature = React.useMemo(() => {
		const floc = (selectedLocation.flocCode || "").trim().toLowerCase();
		const locationId = (selectedLocation.id || "").trim().toLowerCase();
		const equipmentId = (equipment?.id || "").trim().toLowerCase();
		const equipmentNumber = (equipment?.equipmentNumber || "").trim().toLowerCase();
		return [locationId, floc, equipmentId, equipmentNumber].join("|");
	}, [equipment?.equipmentNumber, equipment?.id, selectedLocation.flocCode, selectedLocation.id]);

	const persistAttachmentDraftState = React.useCallback(() => {
		const payload: StoredAttachmentState = {
			operationSignature,
			attachments: attachments.map((attachment) => ({
				id: attachment.id,
				sourceId: attachment.sourceId,
				fileName: attachment.fileName,
				mimeType: attachment.mimeType,
				contentBase64: attachment.contentBase64
			}))
		};

		sessionStorage.setItem(ATTACHMENT_TEMP_STORAGE_KEY, JSON.stringify(payload));
	}, [attachments, operationSignature]);

	const clearAttachmentMemory = React.useCallback(
		(clearStorage: boolean) => {
			setAttachments((current) => {
				for (const attachment of current) {
					if (attachment.objectUrl) {
						URL.revokeObjectURL(attachment.objectUrl);
					}
				}
				return [];
			});

			if (previewObjectUrlRef.current) {
				URL.revokeObjectURL(previewObjectUrlRef.current);
				previewObjectUrlRef.current = "";
			}

			setActivePdfPreview("");
			setActiveCognitePreview((current) => {
				DocumentViewerService.revokeObjectUrl(current?.objectUrl);
				return null;
			});
			setIsPdfPreviewExpanded(false);

			if (clearStorage) {
				sessionStorage.removeItem(ATTACHMENT_TEMP_STORAGE_KEY);
			}
		},
		[]
	);

	// Cleanup effect for Cognite preview document source
	React.useEffect(() => {
		return () => {
			setActiveCognitePreview((current) => {
				DocumentViewerService.revokeObjectUrl(current?.objectUrl);
				return null;
			});
		};
	}, []);

	React.useEffect(() => {
		let isActive = true;

		const loadOpenNotifications = async () => {
			if (!equipment && !selectedLocation.flocCode) {
				if (isActive) {
					setOpenNotificationCount(0);
					setOpenNotificationDetails([]);
				}
				return;
			}

			try {
				if (isActive) {
					setIsCountLoading(true);
				}

				const [count, details] = await Promise.all([
					NotificationService.getOpenNotificationCount(context, selectedLocation, equipment),
					NotificationService.getOpenNotificationDetails(context, selectedLocation, equipment, 5)
				]);

				if (isActive) {
					setOpenNotificationCount(count);
					setOpenNotificationDetails(details);
				}
			} catch {
				if (isActive) {
					setOpenNotificationCount(0);
					setOpenNotificationDetails([]);
				}
			} finally {
				if (isActive) {
					setIsCountLoading(false);
				}
			}
		};

		loadOpenNotifications();

		return () => {
			isActive = false;
		};
	}, [context, equipment, selectedLocation.flocCode]);

	React.useEffect(() => {
		attachmentsRef.current = attachments;
	}, [attachments]);

	React.useEffect(() => {
		const previousSignature = operationSignatureRef.current;
		if (previousSignature && previousSignature !== operationSignature) {
			clearAttachmentMemory(true);
		}

		operationSignatureRef.current = operationSignature;
	}, [clearAttachmentMemory, operationSignature]);

	React.useEffect(() => {
		try {
			const rawState = sessionStorage.getItem(ATTACHMENT_TEMP_STORAGE_KEY);
			if (!rawState) {
				return;
			}

			const parsed = JSON.parse(rawState) as StoredAttachmentState;
			if (parsed.operationSignature !== operationSignature) {
				sessionStorage.removeItem(ATTACHMENT_TEMP_STORAGE_KEY);
				return;
			}

			const restored = (parsed.attachments || []).map((attachment) => {
				const isPdf = (attachment.mimeType || "").toLowerCase().includes("pdf");
				if (!isPdf) {
					return { ...attachment } as LocalAttachment;
				}

				try {
					const binary = atob(attachment.contentBase64 || "");
					const bytes = new Uint8Array(binary.length);
					for (let i = 0; i < binary.length; i += 1) {
						bytes[i] = binary.charCodeAt(i);
					}

					const blob = new Blob([bytes], { type: attachment.mimeType || "application/pdf" });
					return {
						...attachment,
						objectUrl: URL.createObjectURL(blob)
					} as LocalAttachment;
				} catch {
					return { ...attachment } as LocalAttachment;
				}
			});

			setAttachments(restored);
			const firstPdf = restored.find((attachment) => Boolean(attachment.objectUrl));
			if (firstPdf?.objectUrl) {
				setActivePdfPreview(firstPdf.objectUrl);
			}
		} catch {
			sessionStorage.removeItem(ATTACHMENT_TEMP_STORAGE_KEY);
		}
	}, [operationSignature]);

	React.useEffect(() => {
		if (attachments.length === 0) {
			sessionStorage.removeItem(ATTACHMENT_TEMP_STORAGE_KEY);
			return;
		}

		const payload: StoredAttachmentState = {
			operationSignature,
			attachments: attachments.map((attachment) => ({
				id: attachment.id,
				sourceId: attachment.sourceId,
				fileName: attachment.fileName,
				mimeType: attachment.mimeType,
				contentBase64: attachment.contentBase64
			}))
		};

		sessionStorage.setItem(ATTACHMENT_TEMP_STORAGE_KEY, JSON.stringify(payload));
	}, [attachments, operationSignature]);

	React.useEffect(() => {
		return () => {
			for (const attachment of attachmentsRef.current) {
				if (attachment.objectUrl) {
					URL.revokeObjectURL(attachment.objectUrl);
				}
			}
		};
	}, []);

	React.useEffect(() => {
		let isActive = true;

		const loadDynamicOptions = async () => {
			try {
				const options = await NotificationOptionsService.getFormOptions(context, selectedLocation);

				if (!isActive) {
					return;
				}

				setNotificationTypeOptions(
					options.notificationTypeOptions.length > 0
						? options.notificationTypeOptions
						: DEFAULT_NOTIFICATION_TYPE_OPTIONS
				);
				setEquipmentPrepOptions(
					options.equipmentPrepOptions.length > 0
						? options.equipmentPrepOptions
						: DEFAULT_EQUIPMENT_PREP_OPTIONS
				);
				setMaintenanceActivityTypeOptions(options.maintenanceActivityTypeOptions);
				setSafetyOptions(options.safetyOptions);
				setEnvironmentOptions(options.environmentOptions);
				setEquipmentCategoryOptions(options.equipmentCategoryOptions);
				setCardModes(options.cardModes || {});

				const preferredType =
					options.notificationTypeOptions.find((option) =>
						option.label.toLowerCase().includes("cr - maintenance request")
					) || options.notificationTypeOptions[0];

				if (preferredType) {
					setNotificationInput((current) => {
						const hasCurrentType = options.notificationTypeOptions.some(
							(option) => option.value === current.notificationType
						);

						return {
							...current,
							notificationType: hasCurrentType
								? current.notificationType
								: preferredType.value
						};
					});
				}
			} catch {
				// Keep fallback options when dynamic loading fails.
			}
		};

		loadDynamicOptions();

		return () => {
			isActive = false;
		};
	}, [context, selectedLocation]);

	const equipmentTitle =
		equipment?.sortField || equipment?.equipmentNumber || "Equipment Not Selected";
	const equipmentSubtitle =
		equipment?.description || equipment?.functionalLocationName || selectedLocation.flocCode || "";
	const flocTitle = selectedLocation.name || equipment?.functionalLocationName || selectedLocation.flocCode || "";
	const cogniteFlocInput =
		equipment?.functionalLocationName || selectedLocation.name || selectedLocation.flocCode || "";
	const cogniteEquipmentInput = equipment?.equipmentNumber || equipment?.sortField || "";
	const cogniteSelectionInput =
		cogniteSelectionMode === "equipment" ? cogniteEquipmentInput : cogniteFlocInput;

	const canAdvanceFromInitial =
		Boolean(notificationInput.firstNoticed) && Boolean(notificationInput.longDescription.trim());

	const getCardMode = React.useCallback(
		(cardName: string): "default" | "hide" | "required" => cardModes[cardName] || "default",
		[cardModes]
	);

	const isCardHidden = React.useCallback(
		(cardName: string) => getCardMode(cardName) === "hide",
		[getCardMode]
	);

	const isCardRequired = React.useCallback(
		(cardName: string) => getCardMode(cardName) === "required",
		[getCardMode]
	);

	const canCreateNotification =
		canAdvanceFromInitial &&
		Boolean(notificationInput.notificationType) &&
		(!isCardRequired(CARD_NAMES.SAFETY_RELATED) || Boolean(notificationInput.safetyImpact)) &&
		(!isCardRequired(CARD_NAMES.ENVIRONMENT_RELATED) || Boolean(notificationInput.environmentImpact)) &&
		(!isCardRequired(CARD_NAMES.EQUIPMENT_CATEGORY) || Boolean(notificationInput.equipmentCategory)) &&
		(!showMaintenanceActivityType ||
			!isCardRequired(CARD_NAMES.MAINTENANCE_ACTIVITY_TYPE) ||
			Boolean(notificationInput.maintenanceActivityType?.trim())) &&
		(!isCardRequired(CARD_NAMES.REGULATORY) ||
			notificationInput.regulatory !== "Yes" ||
			Boolean(notificationInput.requiredDate));

	const formatCreatedOn = React.useCallback((rawDate: string) => {
		if (!rawDate) {
			return "";
		}

		const parsed = new Date(rawDate);
		if (Number.isNaN(parsed.getTime())) {
			return "";
		}

		return parsed.toLocaleDateString(undefined, {
			year: "numeric",
			month: "short",
			day: "numeric"
		});
	}, []);

	const formatCompactDate = React.useCallback((rawDate: string) => {
		if (!rawDate) {
			return "";
		}

		const parsed = new Date(rawDate);
		if (Number.isNaN(parsed.getTime())) {
			return "";
		}

		return parsed.toLocaleDateString(undefined, {
			month: "numeric",
			day: "numeric",
			year: "numeric"
		});
	}, []);

	const readFileAsDataUrl = React.useCallback((file: File): Promise<string> => {
		return new Promise((resolve, reject) => {
			const reader = new FileReader();
			reader.onload = () => resolve(String(reader.result || ""));
			reader.onerror = () => reject(new Error("Unable to read attachment."));
			reader.readAsDataURL(file);
		});
	}, []);

	const extractBase64 = React.useCallback((dataUrl: string): string => {
		const parts = dataUrl.split(",");
		return parts.length > 1 ? parts[1] : "";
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

	const setPdfPreviewFromBase64 = React.useCallback((rawBase64: string, mimeType?: string): boolean => {
		const normalized = normalizeBase64(rawBase64);
		if (!normalized) {
			return false;
		}

		try {
			const binary = atob(normalized);
			const bytes = new Uint8Array(binary.length);
			for (let i = 0; i < binary.length; i += 1) {
				bytes[i] = binary.charCodeAt(i);
			}

			if (previewObjectUrlRef.current) {
				URL.revokeObjectURL(previewObjectUrlRef.current);
			}

			const blob = new Blob([bytes], { type: mimeType || "application/pdf" });
			const objectUrl = URL.createObjectURL(blob);
			previewObjectUrlRef.current = objectUrl;
			setActivePdfPreview(objectUrl);
			return true;
		} catch {
			return false;
		}
	}, [normalizeBase64]);

	const setPdfPreviewFromUrl = React.useCallback(async (fileUrl: string): Promise<boolean> => {
		const trimmedUrl = (fileUrl || "").trim();
		if (!trimmedUrl) {
			return false;
		}

		try {
			const response = await fetch(trimmedUrl, { credentials: "omit" });
			if (!response.ok) {
				return false;
			}

			const blob = await response.blob();
			if (previewObjectUrlRef.current) {
				URL.revokeObjectURL(previewObjectUrlRef.current);
			}

			const objectUrl = URL.createObjectURL(blob);
			previewObjectUrlRef.current = objectUrl;
			setActivePdfPreview(objectUrl);
			return true;
		} catch {
			return false;
		}
	}, []);

	React.useEffect(() => {
		return () => {
			if (previewObjectUrlRef.current) {
				URL.revokeObjectURL(previewObjectUrlRef.current);
				previewObjectUrlRef.current = "";
			}
		};
	}, []);

	const openAttachmentPicker = React.useCallback(() => {
		attachmentInputRef.current?.click();
	}, []);

	const openAttachmentModal = React.useCallback(() => {
		setShowAttachmentModal(true);
		setShowCogniteFiles(false);
		setCogniteSelectionMode("floc");
		setIsPdfPreviewExpanded(false);
	}, []);

	const closeAttachmentModal = React.useCallback(() => {
		setShowAttachmentModal(false);
		setShowCogniteFiles(false);
		setCogniteSelectionMode("floc");
		setIsPdfPreviewExpanded(false);
		setCogniteCategoryFilter("");
		setCogniteSubCategoryFilter("");
		setCogniteTextFilter("");
		if (previewObjectUrlRef.current) {
			URL.revokeObjectURL(previewObjectUrlRef.current);
			previewObjectUrlRef.current = "";
		}
		setActivePdfPreview("");
	}, []);

	const backToAttachmentLanding = React.useCallback(() => {
		setShowCogniteFiles(false);
		setIsPdfPreviewExpanded(false);
		setStatusMessage("");
	}, []);

	const loadCogniteFiles = React.useCallback(async () => {
		if (!cogniteSelectionInput) {
			setCogniteFiles([]);
			return;
		}

		try {
			setIsCogniteLoading(true);
			const files = await NotificationService.getCogniteFiles(
				context,
				cogniteSelectionMode,
				cogniteSelectionInput,
				200
			);
			setCogniteFiles(files);
		} catch {
			setCogniteFiles([]);
		} finally {
			setIsCogniteLoading(false);
		}
	}, [cogniteSelectionInput, cogniteSelectionMode, context]);

	const openCogniteFiles = React.useCallback(async () => {
		if (!cogniteSelectionInput) {
			setStatusMessage(
				cogniteSelectionMode === "equipment"
					? "Equipment value is not available to load Cognite files."
					: "FLOC value is not available to load Cognite files."
			);
			return;
		}

		setStatusMessage("");
		setShowCogniteFiles(true);
		setIsPdfPreviewExpanded(false);
		if (!isCogniteLoading) {
			await loadCogniteFiles();
		}
	}, [cogniteSelectionInput, cogniteSelectionMode, isCogniteLoading, loadCogniteFiles]);

	const toSafeFileName = React.useCallback((name: string, extension: string) => {
		const base = (name || "").trim() || "cognite-file";
		const ext = (extension || "").trim().replace(/^\./, "").toLowerCase();
		if (!ext || base.toLowerCase().endsWith(`.${ext}`)) {
			return base;
		}

		return `${base}.${ext}`;
	}, []);

	const addCogniteFile = React.useCallback(async (file: CogniteFileItem) => {
		try {
			setStatusMessage("Downloading Cognite file...");
			const contentBase64 = await NotificationService.getCogniteFileContentBase64(
				context,
				file.sourceId
			);
			if (!contentBase64) {
				setStatusMessage("Unable to download selected Cognite file.");
				return;
			}

			const normalizedBase64 = normalizeBase64(contentBase64);
			if (!normalizedBase64) {
				setStatusMessage("Selected Cognite file returned invalid content.");
				return;
			}

			const mime = (file.mimeType || "").toLowerCase();
			const name = (file.name || "").toLowerCase();
			const sourceId = (file.sourceId || "").toLowerCase();
			const extension = (file.extension || "").toLowerCase();
			const isPdf =
				mime.includes("pdf") ||
				extension === "pdf" ||
				name.endsWith(".pdf") ||
				sourceId.endsWith(".pdf") ||
				normalizedBase64.startsWith("JVBERi0");

			let objectUrl: string | undefined;
			if (isPdf) {
				const binary = atob(normalizedBase64);
				const bytes = new Uint8Array(binary.length);
				for (let i = 0; i < binary.length; i += 1) {
					bytes[i] = binary.charCodeAt(i);
				}
				const blob = new Blob([bytes], { type: "application/pdf" });
				objectUrl = URL.createObjectURL(blob);
			}

			const prepared: LocalAttachment = {
				id: `${Date.now()}-${file.id}-${Math.random().toString(36).slice(2)}`,
				sourceId: (file.sourceId || file.id || "").trim().toLowerCase(),
				fileName: toSafeFileName(file.name, file.extension),
				mimeType: isPdf ? "application/pdf" : (file.mimeType || "application/octet-stream"),
				contentBase64: normalizedBase64,
				objectUrl
			};

			setAttachments((current) => [...current, prepared]);
			setStatusMessage("Cognite file added.");
		} catch {
			setStatusMessage("Unable to add Cognite file.");
		}
	}, [context, toSafeFileName]);

	const viewCogniteFile = React.useCallback((file: CogniteFileItem) => {
		const showFlowFile = async () => {
			if (!file.sourceId) {
				if (file.fileUrl) {
					if (file.mimeType === "application/pdf") {
						setActivePdfPreview(file.fileUrl);
						return;
					}

					window.open(file.fileUrl, "_blank", "noopener,noreferrer");
					return;
				}

				setStatusMessage("File source id is not available for preview.");
				return;
			}

			const contentBase64 = await NotificationService.getCogniteFileContentBase64(
				context,
				file.sourceId
			);

			if (!contentBase64) {
				if (file.fileUrl) {
					if ((file.mimeType || "").toLowerCase().includes("pdf")) {
						const loadedFromUrl = await setPdfPreviewFromUrl(file.fileUrl);
						if (loadedFromUrl) {
							setStatusMessage("");
							setIsPdfPreviewExpanded(false);
							return;
						}

						setActivePdfPreview(file.fileUrl);
						setStatusMessage("Cognite PDF URL could not be loaded for preview.");
						return;
					}

					window.open(file.fileUrl, "_blank", "noopener,noreferrer");
					setStatusMessage("Cognite file URL opened in a new tab because preview content was unavailable.");
					return;
				}

				setStatusMessage("File content is not available for preview from Cognite.");
				return;
			}

			const normalizedBase64 = normalizeBase64(contentBase64);
			if (!normalizedBase64) {
				setStatusMessage("File content is not available for preview.");
				return;
			}

			const mime = (file.mimeType || "").toLowerCase();
			const name = (file.name || "").toLowerCase();
			const sourceId = (file.sourceId || "").toLowerCase();
			const extension = (file.extension || "").toLowerCase();
			const isPdf =
				mime.includes("pdf") ||
				extension === "pdf" ||
				name.endsWith(".pdf") ||
				sourceId.endsWith(".pdf") ||
				normalizedBase64.startsWith("JVBERi0");
			if (isPdf) {
				try {
					const source = DocumentViewerService.createSourceFromBase64(normalizedBase64, {
						fileName: file.name || "cognite-document.pdf",
						mimeType: file.mimeType || "application/pdf"
					});
					setActiveCognitePreview((current) => {
						DocumentViewerService.revokeObjectUrl(current?.objectUrl);
						return source;
					});
					setStatusMessage("");
				} catch (error) {
					setStatusMessage(error instanceof Error ? error.message : "Unable to render PDF preview.");
				}
				return;
			}

			const dataUrl = `data:${file.mimeType || "application/octet-stream"};base64,${normalizedBase64}`;
			window.open(dataUrl, "_blank", "noopener,noreferrer");
		};

		void showFlowFile();
	}, [context, normalizeBase64]);

	const onCogniteSelectionModeChanged = React.useCallback((mode: CogniteSelectionMode) => {
		if (mode !== cogniteSelectionMode) {
			clearAttachmentMemory(true);
		}
		setCogniteSelectionMode(mode);
		setCogniteFiles([]);
		setCogniteCategoryFilter("");
		setCogniteSubCategoryFilter("");
		setCogniteTextFilter("");
		setStatusMessage("");
	}, [clearAttachmentMemory, cogniteSelectionMode]);

	const togglePdfPreviewExpanded = React.useCallback(() => {
		setIsPdfPreviewExpanded((value) => !value);
	}, []);

	const closePdfPreview = React.useCallback(() => {
		if (previewObjectUrlRef.current) {
			URL.revokeObjectURL(previewObjectUrlRef.current);
			previewObjectUrlRef.current = "";
		}
		setActivePdfPreview("");
		setActiveCognitePreview((current) => {
			DocumentViewerService.revokeObjectUrl(current?.objectUrl);
			return null;
		});
		setIsPdfPreviewExpanded(false);
	}, []);

	const attachActiveCognitePreview = React.useCallback(
		(attachment?: { fileName: string; mimeType: string; contentBase64: string }) => {
			const picked = attachment || (activeCognitePreview
				? {
					fileName: activeCognitePreview.fileName || "cognite-document.pdf",
					mimeType: activeCognitePreview.mimeType || "application/octet-stream",
					contentBase64: activeCognitePreview.base64 || ""
				}
				: undefined);

			if (!picked?.contentBase64) {
				setStatusMessage("No file available to attach.");
				return;
			}

			const normalizedBase64 = normalizeBase64(picked.contentBase64);
			if (!normalizedBase64) {
				setStatusMessage("Selected Cognite file returned invalid content.");
				return;
			}

			const safeName = toSafeFileName(picked.fileName, "");
			const mime = (picked.mimeType || "application/octet-stream").trim() || "application/octet-stream";
			const isPdf = mime.toLowerCase().includes("pdf") || safeName.toLowerCase().endsWith(".pdf");

			let objectUrl: string | undefined;
			if (isPdf) {
				try {
					objectUrl = DocumentViewerService.createObjectUrlFromBase64(normalizedBase64, mime);
				} catch {
					objectUrl = undefined;
				}
			}

			const prepared: LocalAttachment = {
				id: `${Date.now()}-${safeName}-${Math.random().toString(36).slice(2)}`,
				fileName: safeName,
				mimeType: mime,
				contentBase64: normalizedBase64,
				objectUrl
			};

			setAttachments((current) => [...current, prepared]);
			setStatusMessage("Cognite file attached.");
		},
		[activeCognitePreview, normalizeBase64, toSafeFileName]
	);

	const removeAttachment = React.useCallback((id: string) => {
		setAttachments((current) => {
			const target = current.find((attachment) => attachment.id === id);
			if (target?.objectUrl) {
				URL.revokeObjectURL(target.objectUrl);
			}

			const next = current.filter((attachment) => attachment.id !== id);
			if (target?.objectUrl && activePdfPreview === target.objectUrl) {
				setActivePdfPreview(next.find((attachment) => attachment.objectUrl)?.objectUrl || "");
				setIsPdfPreviewExpanded(false);
			}

			return next;
		});
	}, [activePdfPreview]);

	const viewAttachment = React.useCallback((attachment: LocalAttachment) => {
		if (!attachment?.contentBase64) {
			setStatusMessage("File content is not available for preview.");
			return;
		}

		const mime = (attachment.mimeType || "").toLowerCase();
		const fileName = (attachment.fileName || "").toLowerCase();
		const isPdf = mime.includes("pdf") || fileName.endsWith(".pdf");

		// Open PDF files in document viewer if callback is available
		if (isPdf && onOpenDocumentPreview) {
			onOpenDocumentPreview(attachment.contentBase64);
			return;
		}

		// For non-PDF files with local object URL, show in inline preview
		if (attachment.objectUrl) {
			setActivePdfPreview(attachment.objectUrl);
			setIsPdfPreviewExpanded(false);
			setStatusMessage("");
			return;
		}

		// Open other files in new tab
		const dataUrl = `data:${attachment.mimeType || "application/octet-stream"};base64,${attachment.contentBase64}`;
		window.open(dataUrl, "_blank", "noopener,noreferrer");
	}, [onOpenDocumentPreview]);

	const onAttachmentSelected = React.useCallback(async (event: React.ChangeEvent<HTMLInputElement>) => {
		const files = Array.from(event.target.files || []);
		if (files.length === 0) {
			return;
		}

		try {
			const mapped = await Promise.all(
				files.map(async (file) => {
					const dataUrl = await readFileAsDataUrl(file);
					const objectUrl = file.type.toLowerCase().includes("pdf") ? URL.createObjectURL(file) : undefined;

					return {
						id: `${Date.now()}-${file.name}-${Math.random().toString(36).slice(2)}`,
						fileName: file.name,
						mimeType: file.type || "application/octet-stream",
						contentBase64: extractBase64(dataUrl),
						objectUrl
					} as LocalAttachment;
				})
			);

			setAttachments((current) => [...current, ...mapped]);
			const firstPdf = mapped.find((attachment) => attachment.objectUrl);
			if (firstPdf?.objectUrl && !activePdfPreview) {
				setActivePdfPreview(firstPdf.objectUrl);
				setIsPdfPreviewExpanded(false);
			}
		} catch {
			setStatusMessage("Unable to read one or more attachments.");
		} finally {
			if (event.target) {
				event.target.value = "";
			}
		}
	}, [activePdfPreview, extractBase64, readFileAsDataUrl]);

	const selectFirstNoticed = (value: string) => {
		setNotificationInput((current) => ({
			...current,
			firstNoticed: value,
			shortDescription: `First noticed ${value}`
		}));
	};

	const toggleEquipmentPrep = (value: string) => {
		setNotificationInput((current) => {
			const currentValues = current.equipmentPrep || [];
			const exists = currentValues.includes(value);

			return {
				...current,
				equipmentPrep: exists
					? currentValues.filter((item) => item !== value)
					: [...currentValues, value]
			};
		});
	};

	const resetForm = () => {
		setShowExtendedQuestions(false);
		setShowMaintenanceActivityType(false);
		setShowSuccessScreen(false);
		setStatusMessage("");
		setSuccessMessage("Your notification has been created.");
		clearAttachmentMemory(true);
		setNotificationInput((current) => ({
			...current,
			firstNoticed: "",
			shortDescription: "",
			longDescription: ""
		}));
	};

	const handleBack = React.useCallback(() => {
		// Back from Create Notification should start fresh when user opens New Notification again.
		clearAttachmentMemory(true);
		onBack();
	}, [clearAttachmentMemory, onBack]);

	const handleHome = React.useCallback(() => {
		clearAttachmentMemory(true);
		onHome();
	}, [clearAttachmentMemory, onHome]);

	const continueToExtendedQuestions = () => {
		if (!canAdvanceFromInitial) {
			setStatusMessage("Select first noticed and describe what you are observing.");
			return;
		}

		setShowExtendedQuestions(true);
		setStatusMessage("");
	};

	const submitWithType = async (
		notificationTypeValue?: string,
		successText?: string,
		closeAsTroubleshootingSuccessful = false
	) => {
		try {
			setIsSubmitting(true);
			setStatusMessage(notificationTypeValue ? "Submitting maintenance unnecessary notification..." : "Creating notification...");

			const created = await NotificationService.createNotification(
				context,
				selectedLocation,
				equipment,
				{
					...notificationInput,
					notificationType: notificationTypeValue || notificationInput.notificationType
				},
				closeAsTroubleshootingSuccessful ? "troubleshooting" : "default"
			);

			if (attachments.length > 0) {
				await NotificationService.addAttachments(
					context,
					created.id,
					attachments.map((attachment) => ({
						fileName: attachment.fileName,
						mimeType: attachment.mimeType,
						contentBase64: attachment.contentBase64
					}))
				);
			}

			if (closeAsTroubleshootingSuccessful) {
				await NotificationService.closeNotificationAsTroubleshootingSuccessful(
					context,
					created.id
				);
			}

			setSuccessMessage(successText || "Your notification has been created.");
			setShowSuccessScreen(true);
			setStatusMessage("");
			setOpenNotificationCount((count) => count + 1);
			clearAttachmentMemory(true);
		} catch (error) {
			setStatusMessage(mapCreateNotificationError(error));
		} finally {
			setIsSubmitting(false);
		}
	};

	const submitNoFailNotification = async () => {
		if (!canAdvanceFromInitial) {
			setStatusMessage("Select first noticed and describe what you are observing.");
			return;
		}

		await submitWithType(
			notificationInput.notificationType,
			"Your successful troubleshooting has been recorded.",
			true
		);
	};

	const submitNotification = async () => {
		if (!canCreateNotification) {
			setStatusMessage("Please complete all required questions before creating notification.");
			return;
		}

		await submitWithType();
	};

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

	const addedCogniteSourceIds = React.useMemo(() => {
		return new Set(
			attachments
				.map((attachment) => (attachment.sourceId || "").trim().toLowerCase())
				.filter((value) => Boolean(value))
		);
	}, [attachments]);

	const renderAttachmentPanel = () => (
		<div className="create-attachment-panel">
			<div className="create-attachment-header">
				<span>Attached Files</span>
			</div>

			{attachments.length === 0 ? (
				<div className="create-attachment-empty">There is no file.</div>
			) : (
				<div className="create-attachment-list">
					{attachments.map((attachment) => (
						<div key={attachment.id} className="create-attachment-item">
							<div className="create-attachment-name-text">{attachment.fileName}</div>
							<div className="create-attachment-actions">
								<button
									type="button"
									className="create-attachment-icon-btn"
									onClick={() => viewAttachment(attachment)}
									title="View"
									aria-label="View attachment"
								>
									<svg viewBox="0 0 24 24" aria-hidden="true">
										<path d="M12 5c-5 0-9 4.5-10 7 1 2.5 5 7 10 7s9-4.5 10-7c-1-2.5-5-7-10-7zm0 11a4 4 0 1 1 0-8 4 4 0 0 1 0 8z" />
										<circle cx="12" cy="12" r="2.3" />
									</svg>
								</button>
								<button
									type="button"
									className="create-attachment-icon-btn danger"
									onClick={() => removeAttachment(attachment.id)}
									title="Delete"
									aria-label="Delete attachment"
								>
									<svg viewBox="0 0 24 24" aria-hidden="true">
										<path d="M8 4h8l1 2h4v2H3V6h4l1-2zm1 6h2v8H9v-8zm4 0h2v8h-2v-8z" />
									</svg>
								</button>
							</div>
						</div>
					))}
				</div>
			)}
		</div>
	);

	return (
		<div className="pcf-page">
			<input
				ref={attachmentInputRef}
				type="file"
				multiple
				onChange={onAttachmentSelected}
				style={{ display: "none" }}
			/>
			<div className="pcf-header">
				<button className="pcf-header-button back" onClick={handleBack} title="Back">
					{"<"}
				</button>

				<div className="pcf-header-content">
					<div className="pcf-header-title">Create Notification</div>
					<div className="pcf-header-subtitle">{flocTitle || "Selected Location"}</div>
				</div>

				<button className="pcf-header-button attach" onClick={openAttachmentModal} title="Attachments">
					<svg
						width="28"
						height="28"
						viewBox="0 0 24 24"
						fill="none"
						stroke="white"
						strokeWidth="2.3"
						strokeLinecap="round"
						strokeLinejoin="round"
					>
						<path d="M21.44 11.05l-8.49 8.49a5.5 5.5 0 01-7.78-7.78l8.49-8.49a3.5 3.5 0 114.95 4.95l-8.49 8.49a1.5 1.5 0 01-2.12-2.12l7.78-7.78" />
					</svg>
				</button>

				<button className="pcf-header-button home" onClick={handleHome} title="Home">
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

			<div className="pcf-content" style={{ textAlign: "center" }}>
				{showAttachmentModal && (
					<div className="create-attachment-modal-overlay" role="dialog" aria-modal="true">
						<div className="create-attachment-modal-card">
							<div className="create-attachment-modal-header">
								<div>
									<div className="create-attachment-modal-title">Upload an attachment</div>
									<div className="create-attachment-modal-subtitle">{selectedLocation.flocCode || flocTitle}</div>
								</div>
								{!showCogniteFiles && <DefaultButton text="Close" onClick={closeAttachmentModal} />}
							</div>

							{statusMessage && <div className="create-attachment-status">{statusMessage}</div>}

							{!showCogniteFiles ? (
								<div className="create-attachment-modal-body">
									<div className="create-cognite-mode-group" role="radiogroup" aria-label="Cognite source mode">
										<label className="create-cognite-mode-option">
											<input
												type="radio"
												name="cogniteSelectionMode"
												checked={cogniteSelectionMode === "floc"}
												onChange={() => onCogniteSelectionModeChanged("floc")}
											/>
											<span>FLOC</span>
										</label>
										<label className="create-cognite-mode-option">
											<input
												type="radio"
												name="cogniteSelectionMode"
												checked={cogniteSelectionMode === "equipment"}
												onChange={() => onCogniteSelectionModeChanged("equipment")}
											/>
											<span>Equipment</span>
										</label>
									</div>
									<PrimaryButton text="View Cognite Files" onClick={openCogniteFiles} />
									{renderAttachmentPanel()}
									<DefaultButton text="Upload file" onClick={openAttachmentPicker} />
								</div>
							) : (
								<div className="create-cognite-browser-wrap">
									<div className="create-cognite-topbar">
										<button
											type="button"
											className="create-cognite-back-btn"
											onClick={backToAttachmentLanding}
											title="Back"
										>
											<svg viewBox="0 0 24 24" aria-hidden="true">
												<path d="M14.5 5l-7 7 7 7" />
											</svg>
										</button>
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
										<DefaultButton text="Close" onClick={closeAttachmentModal} />
									</div>

									<div className="create-cognite-search-row" role="radiogroup" aria-label="Cognite source mode">
										<TextField
											placeholder="Filter By Text"
											value={cogniteTextFilter}
											onChange={(_, value) => setCogniteTextFilter(value || "")}
										/>
										<label className="create-cognite-mode-option">
											<input
												type="radio"
												name="cogniteSelectionModeInBrowser"
												checked={cogniteSelectionMode === "floc"}
												onChange={() => onCogniteSelectionModeChanged("floc")}
											/>
											<span>FLOC</span>
										</label>
										<label className="create-cognite-mode-option">
											<input
												type="radio"
												name="cogniteSelectionModeInBrowser"
												checked={cogniteSelectionMode === "equipment"}
												onChange={() => onCogniteSelectionModeChanged("equipment")}
											/>
											<span>Equipment</span>
										</label>
									</div>
									<div className="create-cognite-list">
										{isCogniteLoading ? (
											<div className="create-attachment-empty">Loading Cognite files...</div>
										) : filteredCogniteFiles.length === 0 ? (
											<div className="create-attachment-empty">No files found.</div>
										) : (
											filteredCogniteFiles.map((file) => {
												const sourceKey = (file.sourceId || file.id || "").trim().toLowerCase();
												const isAdded = sourceKey && addedCogniteSourceIds.has(sourceKey);
												return (
													<div key={file.id} className={`create-cognite-item ${isAdded ? "added" : ""}`}>
														<div className="create-cognite-item-main">
															<div className="create-cognite-item-title">{file.name}</div>
															<div className="create-cognite-item-subtitle">{file.subCategory || file.description || "-"}</div>
															<div className="create-cognite-item-meta">Source ID: {file.sourceId || "-"}</div>
															<div className="create-cognite-item-meta">{formatCreatedOn(file.createdOn) || ""}</div>
														</div>
														<div className="create-cognite-item-actions">
															<DefaultButton text="+ Add" onClick={() => void addCogniteFile(file)} />
															<DefaultButton text="View" onClick={() => viewCogniteFile(file)} disabled={!file.sourceId && !file.fileUrl} />
														</div>
													</div>
												);
											})
										)}
									</div>

									{renderAttachmentPanel()}

									{activeCognitePreview && (
										<div className={`create-pdf-viewer-wrap ${isPdfPreviewExpanded ? "expanded" : ""}`}>
											<DocumentViewer
												source={activeCognitePreview}
												onAttach={attachActiveCognitePreview}
												onClose={closePdfPreview}
												viewOnly={false}
											/>
										</div>
									)}

									{activePdfPreview && (
										<div className={`create-pdf-viewer-wrap ${isPdfPreviewExpanded ? "expanded" : ""}`}>
											<div className="create-pdf-action-row">
												<button
													type="button"
													className="create-pdf-action-btn attach"
													onClick={openAttachmentPicker}
												>
													Attach
												</button>
												<button
													type="button"
													className="create-pdf-action-btn annotate"
													onClick={() => setStatusMessage("Annotate will be enabled in the next update.")}
												>
													Annotate
												</button>
												<button
													type="button"
													className="create-pdf-action-btn expand"
													onClick={togglePdfPreviewExpanded}
												>
													{isPdfPreviewExpanded ? "Collapse" : "Expand"}
												</button>
												<button
													type="button"
													className="create-pdf-action-btn close"
													onClick={closePdfPreview}
												>
													Close
												</button>
											</div>
											<div className="create-pdf-viewer-frame">
												<iframe
													title="Cognite PDF Preview"
													className={`create-pdf-viewer ${isPdfPreviewExpanded ? "expanded" : ""}`}
													src={activePdfPreview}
												/>
											</div>
										</div>
									)}
								</div>
							)}
						</div>
					</div>
				)}
				<div className="create-top-strip">
					<div className="create-top-strip-title">Equipment {equipmentTitle}</div>
					<div className="create-top-strip-subtitle">
						{equipmentSubtitle}
					</div>
				</div>

				{showSuccessScreen ? (
					<div className="create-success-message">{successMessage}</div>
				) : (
					<>
						<div className="create-open-notifications-row">
							{isCountLoading ? "Loading Open Notifications..." : `${openNotificationCount} Open Notifications`}
						</div>

						{openNotificationDetails.length > 0 && (
							<div className="create-open-notification-list">
								{openNotificationDetails.map((item) => (
									<div key={item.id || item.ticketNumber} className="create-open-notification-item">
										<div className="create-open-notification-main">
											<div className="create-open-notification-heading">
												{item.ticketNumber || "Open Case"} - Status: {item.status || "Open"}
											</div>
											<div className="create-open-notification-title">{item.title || "No title"}</div>
											<div className="create-open-notification-meta">
												Created On: {formatCompactDate(item.createdOn) || "-"}
											</div>
											<div className="create-open-notification-meta">
												Created By: {item.createdBy || "-"}
											</div>
											<div className="create-open-notification-long-label">Long Text:</div>
											<div className="create-open-notification-long-text">{item.longText || "-"}</div>
										</div>
									</div>
								))}
							</div>
						)}

						{!notificationInput.firstNoticed && (
							<div className="create-first-noticed-block">
								<div className="create-question-title">When did you first notice the issue?</div>

								<div className="create-first-noticed-options">
									{firstNoticedOptions.map((option) => (
										<button
											key={option}
											type="button"
											className="create-first-noticed-button"
											onClick={() => selectFirstNoticed(option)}
										>
											{option}
										</button>
									))}
								</div>
							</div>
						)}

						{notificationInput.firstNoticed && (
							<div className="create-initial-selected-row">
								<DefaultButton text="Start Again" onClick={resetForm} />
								<div className="create-first-noticed-summary">
									First noticed {notificationInput.firstNoticed}
								</div>
							</div>
						)}

						{notificationInput.firstNoticed && (
							<div className="create-observing-block">
								<div className="create-question-title">What are you observing?</div>

								<TextField
									multiline
									rows={5}
									placeholder="Please describe what you are observing here."
									value={notificationInput.longDescription}
									onChange={(_, value) =>
										setNotificationInput((current) => ({ ...current, longDescription: value || "" }))
									}
								/>

								<div className="create-initial-actions">
									<PrimaryButton
										text="Continue Writing Notification"
										disabled={!canAdvanceFromInitial || isSubmitting}
										onClick={continueToExtendedQuestions}
										styles={{
											root: {
												background: "#3d7a13",
												borderColor: "#3d7a13",
												color: "#ffffff",
												minHeight: 44,
												fontWeight: 600
											}
										}}
									/>

									<PrimaryButton
										text="Troubleshooting Successful (Maintenance Unnecessary)"
										disabled={!canAdvanceFromInitial || isSubmitting}
										onClick={submitNoFailNotification}
										styles={{
											root: {
												background: "#3d7a13",
												borderColor: "#3d7a13",
												color: "#ffffff",
												minHeight: 44,
												fontWeight: 600
											}
										}}
									/>
								</div>
							</div>
						)}

						{showExtendedQuestions && (
							<div className="create-extended-questions">
								<div className="create-instruction-text">
									Please answer the next set of questions and click Create Notification when ready.
								</div>

								<div className="create-section">
									<div className="create-question-title">Notification Type?</div>
									<div className="create-radio-list">
										{notificationTypeOptions.map((option) => (
											<label key={option.value} className="create-radio-item">
												<input
													type="radio"
													name="notificationType"
													checked={notificationInput.notificationType === option.value}
													onChange={() =>
														setNotificationInput((current) => ({
															...current,
															notificationType: option.value
														}))
													}
												/>
												<span>{option.label}</span>
											</label>
										))}
									</div>
								</div>

								{!isCardHidden(CARD_NAMES.EQUIPMENT_PREP) && (
								<div className="create-section">
									<div className="create-question-title">Equipment Prep?</div>
									<div className="create-checkbox-list">
										{equipmentPrepOptions.map((option) => (
											<label key={option.value} className="create-checkbox-item">
												<input
													type="checkbox"
													checked={(notificationInput.equipmentPrep || []).includes(option.value)}
													onChange={() => toggleEquipmentPrep(option.value)}
												/>
												<span>{option.label}</span>
											</label>
										))}
									</div>

									<TextField
										placeholder="Other Equipment Prep"
										value={notificationInput.otherEquipmentPrep}
										onChange={(_, value) =>
											setNotificationInput((current) => ({ ...current, otherEquipmentPrep: value || "" }))
										}
									/>
									</div>
									)}

								{!isCardHidden(CARD_NAMES.MAINTENANCE_ACTIVITY_TYPE) && (
								<div className="create-section">
									<div className="create-question-title">Add a Maintenance Activity Type?</div>
									{!showMaintenanceActivityType && (
										<div className="create-yes-button-row">
											<PrimaryButton text="Yes" onClick={() => setShowMaintenanceActivityType(true)} />
										</div>
									)}

									{showMaintenanceActivityType && (
										<div style={{ marginTop: 8 }}>
											<div className="create-question-title">Maintenance Activity Type</div>
											<div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 8 }}>
												<DefaultButton
													text="Remove"
													onClick={() => {
														setShowMaintenanceActivityType(false);
														setNotificationInput((current) => ({ ...current, maintenanceActivityType: "" }));
													}}
												/>
											</div>
											<select
												value={notificationInput.maintenanceActivityType || ""}
												onChange={(event) =>
													setNotificationInput((current) => ({
														...current,
														maintenanceActivityType: event.target.value
													}))
												}
												style={{ width: "100%", minHeight: 36 }}
											>
												<option value="">Select Maintenance Activity Type</option>
												{maintenanceActivityTypeOptions.map((option) => (
													<option key={option.value} value={option.value}>
														{option.label}
													</option>
												))}
											</select>
										</div>
									)}
								</div>
								)}

								{!isCardHidden(CARD_NAMES.TAR_REQUIRED) && (
								<div className="create-section">
									<div className="create-question-title">TAR Required?</div>
									<div className="create-radio-list-inline">
										{yesNoOptions.map((option) => (
											<label key={`tar-${option}`} className="create-radio-item">
												<input
													type="radio"
													name="tarRequired"
													checked={notificationInput.tarRequired === option}
													onChange={() =>
														setNotificationInput((current) => ({
															...current,
															tarRequired: option,
															longTermShutdown: option === "Yes" ? "No" : current.longTermShutdown,
															regulatory: option === "Yes" ? "No" : current.regulatory
														}))
													}
												/>
												<span>{option}</span>
											</label>
										))}
									</div>
								</div>
								)}

								{!isCardHidden(CARD_NAMES.LONG_TERM_SHUTDOWN) && (
								<div className="create-section">
									<div className="create-question-title">Long-Term Shutdown Required?</div>
									<div className="create-radio-list-inline">
										{yesNoOptions.map((option) => (
											<label key={`lts-${option}`} className="create-radio-item">
												<input
													type="radio"
													name="longTermShutdown"
													checked={notificationInput.longTermShutdown === option}
													onChange={() =>
														setNotificationInput((current) => ({
															...current,
															longTermShutdown: option,
															tarRequired: option === "Yes" ? "No" : current.tarRequired,
															regulatory: option === "Yes" ? "No" : current.regulatory
														}))
													}
												/>
												<span>{option}</span>
											</label>
										))}
									</div>
								</div>
								)}

								{!isCardHidden(CARD_NAMES.REGULATORY) && (
								<div className="create-section">
									<div className="create-question-title">Regulatory?</div>
									<div className="create-radio-list-inline">
										{yesNoOptions.map((option) => (
											<label key={`reg-${option}`} className="create-radio-item">
												<input
													type="radio"
													name="regulatory"
													checked={notificationInput.regulatory === option}
													onChange={() =>
														setNotificationInput((current) => ({
															...current,
															regulatory: option,
															tarRequired: option === "Yes" ? "No" : current.tarRequired,
															longTermShutdown: option === "Yes" ? "No" : current.longTermShutdown
														}))
													}
												/>
												<span>{option}</span>
											</label>
										))}
									</div>

									{notificationInput.regulatory === "Yes" && (
										<TextField
											label="Required Date"
											type="date"
											required
											value={notificationInput.requiredDate}
											onChange={(_, value) =>
												setNotificationInput((current) => ({ ...current, requiredDate: value || "" }))
											}
										/>
									)}
								</div>
								)}

								{!isCardHidden(CARD_NAMES.SAFETY_RELATED) && (
								<div className="create-section">
									<div className="create-question-title">Safety/Process Safety Related?</div>
									{isCardRequired(CARD_NAMES.SAFETY_RELATED) && (
										<div className="create-required-label">Required *</div>
									)}
									<div className="create-radio-list">
										{safetyOptions.map((option) => (
											<label key={option.value} className="create-radio-item">
												<input
													type="radio"
													name="safety"
													checked={notificationInput.safetyImpact === option.value}
													onChange={() =>
														setNotificationInput((current) => ({
															...current,
															safetyImpact: option.value
														}))
													}
												/>
												<span>{option.label}</span>
											</label>
										))}
									</div>
								</div>
								)}

								{!isCardHidden(CARD_NAMES.ENVIRONMENT_RELATED) && (
								<div className="create-section">
									<div className="create-question-title">Environment Related?</div>
									{isCardRequired(CARD_NAMES.ENVIRONMENT_RELATED) && (
										<div className="create-required-label">Required *</div>
									)}
									<div className="create-radio-list">
										{environmentOptions.map((option) => (
											<label key={option.value} className="create-radio-item">
												<input
													type="radio"
													name="environment"
													checked={notificationInput.environmentImpact === option.value}
													onChange={() =>
														setNotificationInput((current) => ({
															...current,
															environmentImpact: option.value
														}))
													}
												/>
												<span>{option.label}</span>
											</label>
										))}
									</div>
								</div>
								)}

								{!isCardHidden(CARD_NAMES.EQUIPMENT_CATEGORY) && (
								<div className="create-section">
									<div className="create-question-title">Equipment Category?</div>
									{isCardRequired(CARD_NAMES.EQUIPMENT_CATEGORY) && (
										<div className="create-required-label">Required *</div>
									)}
									<div className="create-radio-list">
										{equipmentCategoryOptions.map((option) => (
											<label key={option.value} className="create-radio-item">
												<input
													type="radio"
													name="equipmentCategory"
													checked={notificationInput.equipmentCategory === option.value}
													onChange={() =>
														setNotificationInput((current) => ({
															...current,
															equipmentCategory: option.value
														}))
													}
												/>
												<span>{option.label}</span>
											</label>
										))}
									</div>
								</div>
								)}

							</div>
						)}

						{showExtendedQuestions && (
							<PrimaryButton
								text={isSubmitting ? "Creating..." : "Create Notification"}
								onClick={submitNotification}
								disabled={!equipment || isSubmitting || !canCreateNotification}
								styles={{
									root: {
										marginTop: 20,
										width: "100%",
										background: "#3d7a13",
										borderColor: "#3d7a13",
										height: 48,
										fontSize: 18,
										fontWeight: 600
									}
								}}
							/>
						)}
					</>
				)}

				{statusMessage && <div className="tab-status-text">{statusMessage}</div>}
			</div>
		</div>
	);
};
