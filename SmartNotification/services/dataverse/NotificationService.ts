import { IInputs } from "../../generated/ManifestTypes";
import { EquipmentItem } from "../../models/EquipmentModels";
import { SelectedLocation } from "../../models/LocationModels";
import {
  NotificationFields,
  NotificationOptionFields,
  NotificationOptionTables,
  NotificationTables
} from "../config/DataverseConfig";
import { FlowConfig } from "../config/FlowConfig";
import { DataverseRepository } from "./DataverseRepository";
import { EnvironmentVariableService } from "./EnvironmentVariableService";

export interface NotificationFormData {
  shortDescription: string;
  longDescription: string;
  additionalComments?: string;
  troubleshootingComments?: string;
  firstNoticed?: string;
  notificationType?: string;
  equipmentPrep?: string[];
  otherEquipmentPrep?: string;
  tarRequired?: "Yes" | "No";
  longTermShutdown?: "Yes" | "No";
  regulatory?: "Yes" | "No";
  safetyImpact?: string;
  environmentImpact?: string;
  equipmentCategory?: string;
  maintenanceActivityType?: string;
  processId?: string;
  requiredDate?: string;
}

export interface NotificationCreateResult {
  id: string;
  ticketNumber: string;
  title: string;
}

export type NotificationCreateMode = "default" | "troubleshooting";

export interface NotificationOpenSummary {
  id: string;
  ticketNumber: string;
  title: string;
  status: string;
  createdOn: string;
  createdBy: string;
  longText: string;
}

export interface NotificationAttachmentInput {
  fileName: string;
  mimeType: string;
  contentBase64: string;
}

export interface CogniteFileItem {
  id: string;
  sourceId: string;
  name: string;
  description: string;
  category: string;
  subCategory: string;
  mimeType: string;
  extension: string;
  createdOn: string;
  fileUrl: string;
}

export type CogniteSelectionMode = "floc" | "equipment";

interface NgmmCogniteConfiguration {
  equipmentApimURL?: string;
  flocApimURL?: string;
  flocFilesApimURL?: string;
  equipmentFilesApimURL?: string;
  flocCanvasEndpoint?: string;
  equipmentCanvasEndpoint?: string;
  getFileBase64BySourceIdURL?: string;
  apiKey?: string;
  apikey?: string;
  api_key?: string;
  subscriptionKey?: string;
  ocpApimSubscriptionKey?: string;
}

export class NotificationService {
  private static readonly INCIDENT_ACCOUNT_BIND = "customerid_account@odata.bind";
  private static readonly INCIDENT_CONTACT_BIND = "customerid_contact@odata.bind";
  private static readonly INCIDENT_OBJECT_TYPE_NAME = "incident";
  private static readonly ENGLISH_LANGUAGE_CODE = 1033;
  private static readonly SYSTEMUSER_BIND_PATH = "systemusers";
  private static readonly CUSTOMERASSET_BIND_PATH = "msdyn_customerassets";
  private static readonly FUNCTIONALLOCATION_BIND_PATH = "msdyn_functionallocations";
  private static readonly RISKDESCRIPTION_BIND_PATH = "ngmm_riskdescriptions";
  private static readonly MAINTENANCE_ACTIVITY_TYPE_BIND_PATH ="ngmm_maintenanceactivitytypes";
  private static readonly INCIDENT_BIND_PATH = "incidents";
  private static readonly ANNOTATION_TABLE = "annotation";
  private static readonly CREATED_ON_FIELD = "createdon";
  private static readonly STATUS_FIELD = "statuscode";
  private static readonly MAX_TITLE_LENGTH = 40;
  private static readonly ZERO_PROCESS_ID = "00000000-0000-0000-0000-000000000000";
  private static readonly NOTIFICATION_STATUS_SUBMITTED_FOR_APPROVAL = 491870001;
  private static readonly DUPLICATE_CHECK_REQUIRED = 2;
  private static readonly CLOSE_INCIDENT_ACTION_NAME = "CloseIncident";
  private static readonly CLOSE_INCIDENT_STATUS_TROUBLESHOOTING_SUCCESSFUL = 474190011;
  private static readonly INCIDENT_RESOLUTION_STATUS_COMPLETED = 2;
  private static readonly RISK_LOOKUP_BINDINGS: {
    fieldName: string;
    inputKey: "environmentImpact" | "safetyImpact" | "equipmentCategory";
    riskKeyword: string;
  }[] = [
    {
      fieldName: NotificationFields.environment,
      inputKey: "environmentImpact",
      riskKeyword: "environment"
    },
    {
      fieldName: NotificationFields.safety,
      inputKey: "safetyImpact",
      riskKeyword: "safety"
    },
    {
      fieldName: NotificationFields.equipmentCategory,
      inputKey: "equipmentCategory",
      riskKeyword: "equipment"
    }
  ];

  private static readonly FLOW_REQUEST_EMAIL_KEYS = [
    "requestedByEmail",
    "requesterEmail",
    "requestedbyemail",
    "requesteremail"
  ];
  private static readonly FLOW_REQUEST_USERID_KEYS = [
    "requestedByUserId",
    "requesterUserId",
    "requestedById",
    "requestedbyuserid",
    "requesteruserid",
    "requestedbyid"
  ];
  private static readonly CONFIG_TABLE = "ngmm_configsettings";
  private static readonly CONFIG_NAME_FIELD = "ngmm_name";
  private static readonly CONFIG_VALUE_FIELD = "ngmm_value";
  private static readonly COGNITE_CONFIG_NAME = "NGMM cognite Configuration";

  public static async getOpenNotificationCount(
    context: ComponentFramework.Context<IInputs>,
    selectedLocation: SelectedLocation,
    equipment: EquipmentItem | null
  ): Promise<number> {
    const filters = this.buildOpenCountFilters(selectedLocation, equipment);
    if (!filters) {
      return 0;
    }

    const query =
      `?$select=${NotificationFields.id}` +
      `&$filter=statecode eq 0 and ${filters}` +
      "&$top=250";

    try {
      const result = await DataverseRepository.retrieveMultiple(
        context,
        NotificationTables.notification,
        query
      );
      return result.entities.length;
    } catch {
      return 0;
    }
  }

  public static async getOpenNotificationDetails(
    context: ComponentFramework.Context<IInputs>,
    selectedLocation: SelectedLocation,
    equipment: EquipmentItem | null,
    maxRows = 5
  ): Promise<NotificationOpenSummary[]> {
    const filters = this.buildOpenCountFilters(selectedLocation, equipment);
    if (!filters) {
      return [];
    }

    const safeTop = Math.min(Math.max(maxRows, 1), 25);
    const createdByLookup = "_createdby_value";
    const query =
      `?$select=${NotificationFields.id},${NotificationFields.ticketNumber},${NotificationFields.title},${NotificationFields.longDescription},${createdByLookup},${this.CREATED_ON_FIELD},${this.STATUS_FIELD}` +
      `&$filter=statecode eq 0 and ${filters}` +
      `&$orderby=${this.CREATED_ON_FIELD} desc` +
      `&$top=${safeTop}`;

    try {
      const result = await DataverseRepository.retrieveMultiple(
        context,
        NotificationTables.notification,
        query
      );

      return result.entities.map((row) => ({
        id: this.normalizeGuid(String(row[NotificationFields.id] || "")),
        ticketNumber: String(row[NotificationFields.ticketNumber] || "").trim(),
        title: String(row[NotificationFields.title] || "").trim(),
        status: String(
          row[`${this.STATUS_FIELD}@OData.Community.Display.V1.FormattedValue`] || row[this.STATUS_FIELD] || ""
        ).trim(),
        createdOn: String(row[this.CREATED_ON_FIELD] || "").trim(),
        createdBy: String(
          row[`${createdByLookup}@OData.Community.Display.V1.FormattedValue`] || row[createdByLookup] || ""
        ).trim(),
        longText: String(row[NotificationFields.longDescription] || "").trim()
      }));
    } catch {
      return [];
    }
  }

  public static async addAttachments(
    context: ComponentFramework.Context<IInputs>,
    notificationId: string,
    attachments: NotificationAttachmentInput[]
  ): Promise<void> {
    const recordId = this.normalizeGuid(notificationId || "");
    if (!recordId || !attachments || attachments.length === 0) {
      return;
    }

    let failedCount = 0;

    for (const attachment of attachments) {
      const fileName = (attachment.fileName || "").trim();
      const contentBase64 = (attachment.contentBase64 || "").trim();
      if (!fileName || !contentBase64) {
        continue;
      }

      const payload: ComponentFramework.WebApi.Entity = {
        subject: fileName,
        filename: fileName,
        mimetype: (attachment.mimeType || "application/octet-stream").trim(),
        documentbody: contentBase64,
        isdocument: true,
        "objectid_incident@odata.bind": `/${this.INCIDENT_BIND_PATH}(${recordId})`
      };

      try {
        await DataverseRepository.create(context, this.ANNOTATION_TABLE, payload);
      } catch {
        failedCount += 1;
      }
    }

    if (failedCount > 0) {
      throw new Error("One or more attachments failed to upload.");
    }
  }

  public static async getCogniteFiles(
    context: ComponentFramework.Context<IInputs>,
    selectionMode: CogniteSelectionMode,
    identifier: string,
    maxRows = 100
  ): Promise<CogniteFileItem[]> {
    const normalizedIdentifier = (identifier || "").trim();
    if (!normalizedIdentifier) {
      return [];
    }

    const config = await this.getCogniteApiConfiguration(context);
    const listUrl =
      selectionMode === "equipment"
        ? (config.equipmentFilesApimURL || "").trim()
        : (config.flocFilesApimURL || "").trim();

    if (!listUrl) {
      return [];
    }

    const payload = await this.callCogniteApi(listUrl, config.apiKey || "", normalizedIdentifier);
    const files = this.extractFlowFiles(payload as { files?: unknown[]; response?: unknown } | unknown[]);
    const mapped = files
      .map((row) => this.mapFlowFile(row))
      .filter((row): row is CogniteFileItem => row !== null);

    return mapped.slice(0, Math.min(Math.max(maxRows, 1), 500));
  }

  public static async getCogniteFileContentBase64(
    context: ComponentFramework.Context<IInputs>,
    sourceId?: string
  ): Promise<string> {
    const normalizedSourceId = (sourceId || "").trim();
    if (!normalizedSourceId) {
      return "";
    }

    const config = await this.getCogniteApiConfiguration(context);
    const contentUrl = (config.getFileBase64BySourceIdURL || "").trim();
    if (!contentUrl) {
      return "";
    }

    const payload = await this.callCogniteApi(contentUrl, config.apiKey || "", normalizedSourceId);
    return this.extractBase64FromFlowPayload(payload);
  }

  private static async getCogniteApiConfiguration(
    context: ComponentFramework.Context<IInputs>
  ): Promise<NgmmCogniteConfiguration> {
    const query =
      `?$select=${this.CONFIG_VALUE_FIELD}` +
      `&$filter=${this.CONFIG_NAME_FIELD} eq '${this.COGNITE_CONFIG_NAME.replace(/'/g, "''")}'` +
      "&$top=1";

    try {
      const result = await DataverseRepository.retrieveMultiple(
        context,
        this.CONFIG_TABLE,
        query
      );

      const rawValue = String(result.entities?.[0]?.[this.CONFIG_VALUE_FIELD] || "").trim();
      if (!rawValue) {
        return {};
      }

      const parsed = this.parseCogniteConfiguration(rawValue);
      return this.normalizeCogniteConfiguration(parsed);
    } catch {
      return {};
    }
  }

  private static parseCogniteConfiguration(rawValue: string): unknown {
    let current = String(rawValue || "").trim();

    for (let attempt = 0; attempt < 3; attempt += 1) {
      const normalized = current
        .replace(/^"|"$/g, "")
        .replace(/\\\//g, "/")
        .replace(/\n/g, "")
        .replace(/\r/g, "")
        .replace(/\t/g, "")
        .replace(/\\"/g, '"')
        .trim();

      try {
        const parsed = JSON.parse(normalized) as unknown;
        if (typeof parsed === "string") {
          current = parsed;
          continue;
        }

        return parsed;
      } catch {
        current = normalized;
      }
    }

    return {};
  }

  private static normalizeCogniteConfiguration(parsed: unknown): NgmmCogniteConfiguration {
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {};
    }

    const safe = parsed as Record<string, unknown>;
    const apiKey = this.getFirstStringFieldValue(safe, [
      "apiKey",
      "apikey",
      "api_key",
      "subscriptionKey",
      "ocpApimSubscriptionKey",
      "Ocp-Apim-Subscription-Key"
    ]);

    return {
      equipmentApimURL: this.getFirstStringFieldValue(safe, ["equipmentApimURL"]),
      flocApimURL: this.getFirstStringFieldValue(safe, ["flocApimURL"]),
      flocFilesApimURL: this.getFirstStringFieldValue(safe, ["flocFilesApimURL"]),
      equipmentFilesApimURL: this.getFirstStringFieldValue(safe, ["equipmentFilesApimURL"]),
      flocCanvasEndpoint: this.getFirstStringFieldValue(safe, ["flocCanvasEndpoint"]),
      equipmentCanvasEndpoint: this.getFirstStringFieldValue(safe, ["equipmentCanvasEndpoint"]),
      getFileBase64BySourceIdURL: this.getFirstStringFieldValue(safe, ["getFileBase64BySourceIdURL"]),
      apiKey,
      apikey: apiKey,
      api_key: apiKey,
      subscriptionKey: apiKey,
      ocpApimSubscriptionKey: apiKey
    };
  }

  private static async callCogniteApi(
    endpointUrl: string,
    apiKey: string,
    inputValue: string
  ): Promise<unknown> {
    const baseUrl = (endpointUrl || "").trim();
    if (!baseUrl) {
      return null;
    }

    const headers: Record<string, string> = {
      Accept: "application/json"
    };
    if (apiKey) {
      headers["Dataverse-Apim-Azure-Key"] = apiKey;
      headers["x-api-key"] = apiKey;
      headers["Api-Key"] = apiKey;
      headers["Ocp-Apim-Subscription-Key"] = apiKey;
    }

    const getUrl = `${baseUrl}${encodeURIComponent(inputValue)}`;

    try {
      const getResponse = await fetch(getUrl, {
        method: "GET",
        credentials: "omit",
        headers
      });

      if (getResponse.ok) {
        const text = await getResponse.text();
        if (!text || !text.trim()) {
          return null;
        }

        try {
          return JSON.parse(text);
        } catch {
          return text;
        }
      }

      const postResponse = await fetch(baseUrl, {
        method: "POST",
        credentials: "omit",
        headers: {
          ...headers,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          sourceId: inputValue,
          floc: inputValue,
          equipment: inputValue,
          id: inputValue,
          value: inputValue
        })
      });

      if (!postResponse.ok) {
        return null;
      }

      const postText = await postResponse.text();
      if (!postText || !postText.trim()) {
        return null;
      }

      try {
        return JSON.parse(postText);
      } catch {
        return postText;
      }
    } catch {
      return null;
    }
  }

  private static extractBase64FromFlowPayload(payload: unknown, depth = 0): string {
    if (depth > 5 || payload === null || payload === undefined) {
      return "";
    }

    if (typeof payload === "string") {
      const normalized = this.normalizeFlowBase64(payload);
      if (!normalized) {
        return "";
      }

      const maybeJson = normalized.trim();
      if (
        (maybeJson.startsWith("{") && maybeJson.endsWith("}")) ||
        (maybeJson.startsWith("[") && maybeJson.endsWith("]"))
      ) {
        try {
          return this.extractBase64FromFlowPayload(JSON.parse(maybeJson), depth + 1);
        } catch {
          return "";
        }
      }

      if (/^[a-z][a-z0-9+.-]*:\/\//i.test(normalized)) {
        return "";
      }

      const compact = normalized.replace(/\s+/g, "");
      return /^[a-z0-9+/=_-]+$/i.test(compact) ? compact : "";
    }

    if (Array.isArray(payload)) {
      for (const item of payload) {
        const extracted = this.extractBase64FromFlowPayload(item, depth + 1);
        if (extracted) {
          return extracted;
        }
      }
      return "";
    }

    if (typeof payload === "object") {
      const safe = payload as Record<string, unknown>;
      const keysToTry = [
        "contentBase64",
        "contentBytes",
        "base64",
        "base64Content",
        "encodedContent",
        "response",
        "$content",
        "content",
        "contentData",
        "fileContent",
        "fileBase64",
        "documentbody",
        "body",
        "data",
        "result"
      ];

      for (const key of keysToTry) {
        if (key in safe) {
          const extracted = this.extractBase64FromFlowPayload(safe[key], depth + 1);
          if (extracted) {
            return extracted;
          }
        }
      }

      for (const [key, value] of Object.entries(safe)) {
        if (keysToTry.includes(key)) {
          continue;
        }

        const extracted = this.extractBase64FromFlowPayload(value, depth + 1);
        if (extracted) {
          return extracted;
        }
      }
    }

    return "";
  }

  private static normalizeFlowBase64(value: string): string {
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

    const dataUrlMatch = unescaped.match(/^data:[^;]+;base64,(.+)$/i);
    if (dataUrlMatch && dataUrlMatch[1]) {
      return dataUrlMatch[1].trim();
    }

    return unescaped;
  }

  private static arrayBufferToBase64(buffer: ArrayBuffer): string {
    const bytes = new Uint8Array(buffer);
    if (bytes.length === 0) {
      return "";
    }

    let binary = "";
    const chunkSize = 0x8000;

    for (let index = 0; index < bytes.length; index += chunkSize) {
      const chunk = bytes.subarray(index, index + chunkSize);
      binary += String.fromCharCode(...chunk);
    }

    return btoa(binary);
  }

  private static extractFlowFiles(
    payload:
      | {
          files?: unknown[];
          response?: unknown;
        }
      | unknown[]
  ): unknown[] {
    if (Array.isArray(payload)) {
      return payload;
    }

    if (Array.isArray(payload.files)) {
      return payload.files;
    }

    if (typeof payload.response === "string") {
      const trimmed = payload.response.trim();
      if (!trimmed) {
        return [];
      }

      try {
        const parsed = JSON.parse(trimmed);
        return Array.isArray(parsed) ? parsed : [];
      } catch {
        return [];
      }
    }

    return [];
  }

  private static mapFlowFile(row: unknown): CogniteFileItem | null {
    if (!row || typeof row !== "object") {
      return null;
    }

    const safe = row as Record<string, unknown>;
    const sourceId = this.getFirstStringFieldValue(safe, [
      "sourceId",
      "sourceID",
      "sourceid",
      "source_id",
      "id"
    ]);
    const externalId = this.getFirstStringFieldValue(safe, ["externalId", "externalID", "external_id"]);
    const name = this.getFirstStringFieldValue(safe, ["name", "fileName", "filename", "title", "displayName"]);
    if (!name) {
      return null;
    }

    const mimeType =
      this.getFirstStringFieldValue(safe, ["mimeType", "mimetype", "mime_type", "contentType"]) ||
      "application/octet-stream";
    const fileUrl = this.getFirstStringFieldValue(safe, ["fileUrl", "fileURL", "file_url", "url"]);
    const extension = this.getExtensionFromMimeOrName(mimeType, name);

    return {
      id: externalId || sourceId || name,
      sourceId,
      name,
      description: this.getFirstStringFieldValue(safe, ["description", "fileDescription"]),
      category: this.getFirstStringFieldValue(safe, ["fileCategory", "category"]),
      subCategory: this.getFirstStringFieldValue(safe, ["fileSubcategory", "fileSubCategory", "subCategory"]),
      mimeType,
      extension,
      createdOn: this.getFirstStringFieldValue(safe, ["uploadedTime", "createdOn", "createdAt"]),
      fileUrl
    };
  }

  private static getExtensionFromMimeOrName(mimeType: string, fileName: string): string {
    const normalizedName = (fileName || "").trim();
    const dot = normalizedName.lastIndexOf(".");
    if (dot > -1 && dot < normalizedName.length - 1) {
      return normalizedName.slice(dot + 1).toLowerCase();
    }

    if (!mimeType) {
      return "";
    }

    const slash = mimeType.indexOf("/");
    if (slash > -1 && slash < mimeType.length - 1) {
      return mimeType.slice(slash + 1).toLowerCase();
    }

    return "";
  }

  private static async getCogniteFilesFromFlow(
    context: ComponentFramework.Context<IInputs>,
    flocCode: string
  ): Promise<CogniteFileItem[]> {
    const flowUrl = await EnvironmentVariableService.getValue(
      context,
      FlowConfig.cogniteListFlowUrlSchemaName,
      FlowConfig.cogniteListFlowUrlDefault
    );

    if (!flowUrl) {
      return [];
    }

    const requester = await this.getFlowRequesterContext(context);
    const requestId = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

    try {
      const response = await fetch(flowUrl, {
        method: "POST",
        credentials: "omit",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          floc: flocCode,
          requestId,
          requestedBy: requester
        })
      });

      if (!response.ok) {
        return [];
      }

      const payload = (await response.json()) as
        | {
            success?: boolean;
            files?: unknown[];
            response?: unknown;
          }
        | unknown[];

      if (!this.isFlowPayloadForRequester(payload, requester)) {
        return [];
      }

      const files = this.extractFlowFiles(payload);
      return files
        .map((row) => this.mapFlowFile(row))
        .filter((row) => row !== null);
    } catch {
      return [];
    }
  }

  private static async getFlowRequesterContext(
    context: ComponentFramework.Context<IInputs>
  ): Promise<{ userId: string; userEmail: string; userName: string }> {
    const userId = this.normalizeGuid(context.userSettings.userId || "");
    const userName = String(context.userSettings.userName || "").trim();
    let userEmail = "";

    if (userId) {
      try {
        const user = await DataverseRepository.retrieve(
          context,
          "systemuser",
          userId,
          "?$select=internalemailaddress"
        );
        userEmail = String(user.internalemailaddress || "").trim().toLowerCase();
      } catch {
        userEmail = "";
      }
    }

    return {
      userId,
      userEmail,
      userName
    };
  }

  private static isFlowPayloadForRequester(
    payload: unknown,
    requester: { userId: string; userEmail: string }
  ): boolean {
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
      return true;
    }

    const safe = payload as Record<string, unknown>;

    const hasRequesterEmailMetadata = this.hasAnyStringFieldValue(safe, this.FLOW_REQUEST_EMAIL_KEYS);
    const hasRequesterUserIdMetadata = this.hasAnyStringFieldValue(safe, this.FLOW_REQUEST_USERID_KEYS);

    const responseEmail = this.getFirstStringFieldValue(safe, this.FLOW_REQUEST_EMAIL_KEYS).toLowerCase();
    if (
      hasRequesterEmailMetadata &&
      responseEmail &&
      requester.userEmail &&
      responseEmail !== requester.userEmail
    ) {
      return false;
    }

    const responseUserId = this.normalizeGuid(
      this.getFirstStringFieldValue(safe, this.FLOW_REQUEST_USERID_KEYS)
    );
    if (
      hasRequesterUserIdMetadata &&
      responseUserId &&
      requester.userId &&
      responseUserId !== requester.userId
    ) {
      return false;
    }

    return true;
  }

  private static getFirstStringFieldValue(
    source: Record<string, unknown>,
    keys: string[]
  ): string {
    for (const key of keys) {
      const value = source[key];
      if (typeof value === "string" && value.trim()) {
        return value.trim();
      }
    }

    return "";
  }

  private static hasAnyStringFieldValue(
    source: Record<string, unknown>,
    keys: string[]
  ): boolean {
    for (const key of keys) {
      const value = source[key];
      if (typeof value === "string" && value.trim()) {
        return true;
      }
    }

    return false;
  }

  public static async createNotification(
    context: ComponentFramework.Context<IInputs>,
    selectedLocation: SelectedLocation,
    equipment: EquipmentItem | null,
    input: NotificationFormData,
    mode: NotificationCreateMode = "default"
  ): Promise<NotificationCreateResult> {
    const shortDescription = (input.shortDescription || "").trim();
    if (!shortDescription) {
      throw new Error("Short description is required.");
    }

    const titleSource = (input.longDescription || "").trim() || shortDescription;
    const title = this.buildTitle(selectedLocation, equipment, titleSource);
    const description = this.buildDescription(selectedLocation, equipment, input);
    const customerBinding = await this.resolveCustomerBinding(context, selectedLocation);
    const detailPayload = await this.buildUpdatePayload(
      context,
      selectedLocation,
      equipment,
      input,
      mode
    );

    const createPayload: ComponentFramework.WebApi.Entity = {
      [NotificationFields.title]: title,
      [NotificationFields.description]: description,
      ...customerBinding,
      ...detailPayload
    };

    const created = await this.createNotificationRecord(
      context,
      createPayload
    );

    const ticketField = NotificationFields.ticketNumber;

    try {
      const selectFields = [NotificationFields.title, ticketField].join(",");

      const row = await DataverseRepository.retrieve(
        context,
        NotificationTables.notification,
        created.id,
        `?$select=${selectFields}`
      );

      return {
        id: created.id,
        ticketNumber: String(row[ticketField] || "").trim(),
        title: String(row[NotificationFields.title] || title)
      };
    } catch {
      return {
        id: created.id,
        ticketNumber: "",
        title
      };
    }
  }

  public static async closeNotificationAsTroubleshootingSuccessful(
    context: ComponentFramework.Context<IInputs>,
    notificationId: string
  ): Promise<void> {
    const incidentId = this.normalizeGuid(notificationId || "");
    if (!incidentId) {
      return;
    }

    await DataverseRepository.executeUnboundAction(
      context,
      this.CLOSE_INCIDENT_ACTION_NAME,
      {
        IncidentResolution: {
          "incidentid@odata.bind": `incidents(${incidentId})`,
          subject: "Troubleshooting Successful",
          description: "Notification closed by Smart Notifications Successful Troubleshooting.",
          statuscode: this.INCIDENT_RESOLUTION_STATUS_COMPLETED
        },
        Status: this.CLOSE_INCIDENT_STATUS_TROUBLESHOOTING_SUCCESSFUL
      },
      {
        IncidentResolution: {
          typeName: "mscrm.incidentresolution",
          structuralProperty: 5
        },
        Status: {
          typeName: "Edm.Int32",
          structuralProperty: 1
        }
      }
    );
  }

  private static buildTitle(
    selectedLocation: SelectedLocation,
    equipment: EquipmentItem | null,
    shortDescription: string
  ): string {
    const baseText =
      (shortDescription || "").trim() ||
      equipment?.sortField ||
      equipment?.equipmentNumber ||
      selectedLocation.flocCode ||
      "Notification";

    if (baseText.length > this.MAX_TITLE_LENGTH) {
      return `${baseText.slice(0, 37)}...`;
    }

    return baseText;
  }

  private static async createNotificationRecord(
    context: ComponentFramework.Context<IInputs>,
    payload: ComponentFramework.WebApi.Entity
  ): Promise<ComponentFramework.LookupValue> {
    try {
      return await DataverseRepository.create(
        context,
        NotificationTables.notification,
        payload
      );
    } catch (error) {
      if (!this.shouldRetryAsStringChoicePayload(error)) {
        throw error;
      }

      const retryPayload = this.toStringChoicePayload(payload);
      return DataverseRepository.create(
        context,
        NotificationTables.notification,
        retryPayload
      );
    }
  }

  private static shouldRetryAsStringChoicePayload(error: unknown): boolean {
    const message = this.stringifyError(error).toLowerCase();
    return (
      message.includes("edm.string") &&
      message.includes("cannot convert")
    );
  }

  private static stringifyError(error: unknown): string {
    if (error instanceof Error) {
      return error.message || String(error);
    }

    if (typeof error === "string") {
      return error;
    }

    try {
      return JSON.stringify(error);
    } catch {
      return String(error);
    }
  }

  private static toStringChoicePayload(
    payload: ComponentFramework.WebApi.Entity
  ): ComponentFramework.WebApi.Entity {
    const cloned: ComponentFramework.WebApi.Entity = { ...payload };
    const notificationTypeValue = cloned[NotificationFields.notificationType];
    if (typeof notificationTypeValue === "number") {
      cloned[NotificationFields.notificationType] = String(notificationTypeValue);
    }

    const requirementValue = cloned[NotificationFields.requirement];
    if (typeof requirementValue === "number") {
      cloned[NotificationFields.requirement] = String(requirementValue);
    }

    return cloned;
  }

  private static buildDescription(
    selectedLocation: SelectedLocation,
    equipment: EquipmentItem | null,
    input: NotificationFormData
  ): string {
    const detailLines: string[] = [];

    if (equipment?.equipmentNumber) {
      detailLines.push(`Equipment Number: ${equipment.equipmentNumber}`);
    }
    if (equipment?.sortField) {
      detailLines.push(`Sort Field: ${equipment.sortField}`);
    }
    if (equipment?.functionalLocationName || selectedLocation.name || selectedLocation.flocCode) {
      detailLines.push(
        `Functional Location: ${
          equipment?.functionalLocationName || selectedLocation.name || selectedLocation.flocCode
        }`
      );
    }

    const mainDescription = [
      (input.longDescription || "").trim(),
      (input.troubleshootingComments || "").trim(),
      (input.additionalComments || "").trim(),
      detailLines.join("\n")
    ]
      .filter(Boolean)
      .join("\n\n");

    return mainDescription || "No long description provided.";
  }

  private static async buildUpdatePayload(
    context: ComponentFramework.Context<IInputs>,
    selectedLocation: SelectedLocation,
    equipment: EquipmentItem | null,
    input: NotificationFormData,
    mode: NotificationCreateMode
  ): Promise<ComponentFramework.WebApi.Entity> {
    const nowIso = new Date().toISOString();
    const longDescription = this.buildLongDescriptionForUpdate(input);
    const payload: ComponentFramework.WebApi.Entity = {
      [NotificationFields.longDescription]: longDescription,
      [NotificationFields.notificationDate]: nowIso,
      [NotificationFields.timeDateStamp]: nowIso,
      [NotificationFields.malfunctionStart]: this.getMalfunctionStart(input.firstNoticed),
      [NotificationFields.malfunctionEnd]: nowIso,
      [NotificationFields.status]: this.NOTIFICATION_STATUS_SUBMITTED_FOR_APPROVAL,
      [NotificationFields.duplicateChecked]: this.DUPLICATE_CHECK_REQUIRED,
      [NotificationFields.cancelReason]: "",
      [NotificationFields.holdReason]: "",
      [NotificationFields.sendBackReason]: "",
      [NotificationFields.history]: "",
      [NotificationFields.approvedBy]: null
    };

    const notificationTypeText = String(input.notificationType || "").trim();
    if (notificationTypeText) {
      payload[NotificationFields.notificationType] = notificationTypeText;
    }

    await this.applyRiskLookupBindings(context, selectedLocation, payload, input);
    this.setIfPresent(payload, NotificationFields.other, input.otherEquipmentPrep);
    const equipmentPrepValues = await this.resolveIncidentChoiceValues(
      context,
      NotificationFields.requirement,
      input.equipmentPrep || []
    );
    this.setRequirementValue(payload, equipmentPrepValues);
    await this.setMaintenanceActivityTypeBind(
      context,
      payload,
      input.maintenanceActivityType
    );

    const tarRequiredBoolean = this.parseYesNoBoolean(input.tarRequired);
    if (tarRequiredBoolean !== null) {
      payload[NotificationFields.tarRequired] = tarRequiredBoolean;
    }

    const regulatoryBoolean = this.parseYesNoBoolean(input.regulatory);
    if (regulatoryBoolean !== null) {
      payload[NotificationFields.regulatory] = regulatoryBoolean;
    }

    const longTermShutdownBoolean = this.parseYesNoBoolean(input.longTermShutdown);
    if (longTermShutdownBoolean !== null) {
      payload[NotificationFields.longTermShutdown] = longTermShutdownBoolean;
    }

    const requiredDate = this.parseRequiredDate(input.requiredDate);
    if (requiredDate) {
      payload[NotificationFields.requiredEndDate] = requiredDate.toISOString();
    }
    if (input.regulatory === "Yes") {
      payload[NotificationFields.requiredStartDate] = nowIso;
    }

    payload[NotificationFields.process] = this.ZERO_PROCESS_ID;

    if (mode === "default" && equipment?.id) {
      payload[`${NotificationFields.equipmentAsset}@odata.bind`] =
        `/${this.CUSTOMERASSET_BIND_PATH}(${this.normalizeGuid(equipment.id)})`;
    }

    const functionalLocationId = this.normalizeGuid(
      equipment?.functionalLocationId || selectedLocation.id || ""
    );
    if (functionalLocationId) {
      payload[`${NotificationFields.fsmFunctionalLocation}@odata.bind`] =
        `/${this.FUNCTIONALLOCATION_BIND_PATH}(${functionalLocationId})`;
      payload[`${NotificationFields.functionalLocation}@odata.bind`] =
        `/${this.FUNCTIONALLOCATION_BIND_PATH}(${functionalLocationId})`;
    }
    if (mode === "default") {
      if (equipment?.maintenancePlant) {
        payload[NotificationFields.planningPlant] = equipment.maintenancePlant;
        payload[NotificationFields.workCenterPlant] = equipment.maintenancePlant;
        payload[NotificationFields.maintenancePlant] = equipment.maintenancePlant;
      }
      if (equipment?.plannerGroupId) {
        payload[NotificationFields.plannerGroup] = equipment.plannerGroupId;
      }
      if (equipment?.mainWorkCenter) {
        payload[NotificationFields.mainWorkCenter] = equipment.mainWorkCenter;
      }
    }

    const userId = this.normalizeGuid(context.userSettings.userId);
    if (userId) {
      payload[`${NotificationFields.reportedBy}@odata.bind`] =
        `/${this.SYSTEMUSER_BIND_PATH}(${userId})`;
      payload[`${NotificationFields.submittedBy}@odata.bind`] =
        `/${this.SYSTEMUSER_BIND_PATH}(${userId})`;
    }

    return payload;
  }

  private static async applyRiskLookupBindings(
    context: ComponentFramework.Context<IInputs>,
    selectedLocation: SelectedLocation,
    payload: ComponentFramework.WebApi.Entity,
    input: NotificationFormData
  ): Promise<void> {
    for (const binding of this.RISK_LOOKUP_BINDINGS) {
      await this.setRiskLookupBind(
        context,
        selectedLocation,
        payload,
        binding.fieldName,
        input[binding.inputKey],
        binding.riskKeyword
      );
    }
  }

  private static buildOpenCountFilters(
    selectedLocation: SelectedLocation,
    equipment: EquipmentItem | null
  ): string {
    const equipmentId = this.normalizeGuid(equipment?.id || "");
    if (equipmentId) {
      return `${NotificationFields.equipmentAssetLookup} eq ${equipmentId}`;
    }

    const flocId = this.normalizeGuid(selectedLocation.id || "");
    if (flocId) {
      return `_ngmm_functionallocationid_value eq ${flocId}`;
    }

    return "";
  }

  private static buildLongDescriptionForUpdate(input: NotificationFormData): string {
    return [
      (input.longDescription || "").trim(),
      (input.troubleshootingComments || "").trim(),
      (input.additionalComments || "").trim()
    ]
      .filter(Boolean)
      .join("\n\n");
  }

  private static async resolveCustomerBinding(
    context: ComponentFramework.Context<IInputs>,
    selectedLocation: SelectedLocation
  ): Promise<ComponentFramework.WebApi.Entity> {
    const binding: ComponentFramework.WebApi.Entity = {};

    const businessUnit = (selectedLocation.bu || "").trim();
    if (!businessUnit) {
      return binding;
    }

    try {
      const escaped = this.escapeODataText(
        businessUnit.toLowerCase() === "g&p" ? "Refining" : businessUnit
      );

      const result = await DataverseRepository.retrieveMultiple(
        context,
        "account",
        `?$select=accountid&$filter=name eq '${escaped}'&$top=1`
      );

      const accountId = this.normalizeGuid(String(result.entities[0]?.accountid || ""));
      if (accountId) {
        binding[this.INCIDENT_ACCOUNT_BIND] = `/accounts(${accountId})`;
      }
    } catch {
      // Keep binding empty and let Dataverse enforce required customer if needed.
    }

    if (binding[this.INCIDENT_ACCOUNT_BIND]) {
      return binding;
    }

    try {
      const userId = this.normalizeGuid(context.userSettings.userId);
      if (!userId) {
        return binding;
      }

      const user = await DataverseRepository.retrieve(
        context,
        "systemuser",
        userId,
        "?$select=internalemailaddress"
      );

      const userEmail = String(user.internalemailaddress || "").trim();
      if (!userEmail) {
        return binding;
      }

      const contacts = await DataverseRepository.retrieveMultiple(
        context,
        "contact",
        `?$select=contactid&$filter=emailaddress1 eq '${this.escapeODataText(userEmail)}'&$top=1`
      );

      const contactId = this.normalizeGuid(String(contacts.entities[0]?.contactid || ""));
      if (contactId) {
        binding[this.INCIDENT_CONTACT_BIND] = `/contacts(${contactId})`;
      }
    } catch {
      // Keep empty binding and continue.
    }

    return binding;
  }

  private static setIfPresent(
    payload: ComponentFramework.WebApi.Entity,
    fieldName: string,
    value?: string
  ): void {
    const text = (value || "").trim();
    if (text) {
      payload[fieldName] = text;
    }
  }

  private static setRequirementValue(
    payload: ComponentFramework.WebApi.Entity,
    values: number[]
  ): void {
    if (!values || values.length === 0) {
      return;
    }

    // Serialize as string for schema parity across orgs where this field is Edm.String.
    payload[NotificationFields.requirement] = values.map((value) => String(value)).join(",");
  }

  private static setLookupBindIfGuid(
    payload: ComponentFramework.WebApi.Entity,
    fieldName: string,
    entitySetName: string,
    value?: string
  ): void {
    const normalized = this.normalizeGuid(value || "");
    if (!this.isGuid(normalized)) {
      return;
    }

    payload[`${fieldName}@odata.bind`] = `/${entitySetName}(${normalized})`;
  }

  private static async setMaintenanceActivityTypeBind(
    context: ComponentFramework.Context<IInputs>,
    payload: ComponentFramework.WebApi.Entity,
    value: string | undefined
  ): Promise<void> {
    const activityTypeId = await this.resolveMaintenanceActivityTypeId(context, value);
    if (!activityTypeId) {
      return;
    }

    payload[`${NotificationFields.maintenanceActivityType}@odata.bind`] =
      `/${this.MAINTENANCE_ACTIVITY_TYPE_BIND_PATH}(${activityTypeId})`;
  }

  private static async resolveMaintenanceActivityTypeId(
    context: ComponentFramework.Context<IInputs>,
    value: string | undefined
  ): Promise<string> {
    const normalized = this.normalizeGuid(value || "");
    if (this.isGuid(normalized)) {
      return normalized;
    }

    const label = (value || "").trim();
    if (!label) {
      return "";
    }

    const fields = NotificationOptionFields.maintenanceActivityType;
    const escapedLabel = this.escapeODataText(label);
    const query =
      `?$select=${fields.id}` +
      `&$filter=statecode eq 0 and (` +
      `${fields.name} eq '${escapedLabel}' or ` +
      `${fields.activityType} eq '${escapedLabel}' or ` +
      `${fields.description} eq '${escapedLabel}')` +
      "&$top=1";

    try {
      const result = await DataverseRepository.retrieveMultiple(
        context,
        NotificationOptionTables.maintenanceActivityType,
        query
      );

      return this.normalizeGuid(String(result.entities[0]?.[fields.id] || ""));
    } catch {
      return "";
    }
  }

  private static async setRiskLookupBind(
    context: ComponentFramework.Context<IInputs>,
    selectedLocation: SelectedLocation,
    payload: ComponentFramework.WebApi.Entity,
    fieldName: string,
    value: string | undefined,
    riskElementKeyword: string
  ): Promise<void> {
    const riskId = await this.resolveRiskDescriptionId(
      context,
      selectedLocation,
      value,
      riskElementKeyword
    );
    if (!riskId) {
      return;
    }

    payload[`${fieldName}@odata.bind`] = `/${this.RISKDESCRIPTION_BIND_PATH}(${riskId})`;
  }

  private static async resolveRiskDescriptionId(
    context: ComponentFramework.Context<IInputs>,
    selectedLocation: SelectedLocation,
    value: string | undefined,
    riskElementKeyword: string
  ): Promise<string> {
    const normalized = this.normalizeGuid(value || "");
    if (this.isGuid(normalized)) {
      return normalized;
    }

    const label = (value || "").trim();
    if (!label) {
      return "";
    }

    const fields = NotificationOptionFields.riskDescription;
    const businessUnit = this.normalizeBusinessUnitForRisk((selectedLocation.bu || "").trim());
    const businessUnitGroupId = this.normalizeGuid(selectedLocation.buGroupId || "");
    const filters = ["statecode eq 0"];

    if (businessUnit) {
      filters.push(
        `(${fields.businessUnit} eq '${this.escapeODataText(businessUnit)}' or ${fields.businessUnit} eq 'All')`
      );
    }

    const query =
      `?$select=${fields.id},${fields.description},${fields.riskElement},${fields.businessUnitGroupLookup}` +
      `&$filter=${filters.join(" and ")}` +
      `&$orderby=${fields.priority} desc` +
      "&$top=250";

    try {
      const result = await DataverseRepository.retrieveMultiple(
        context,
        NotificationOptionTables.riskDescription,
        query
      );

      const keyword = riskElementKeyword.toLowerCase();
      const normalizedLabel = this.normalizeLookupLabel(label);
      const candidates: {
        id: string;
        element: string;
        rowBuGroupId: string;
        description: string;
      }[] = [];

      for (const row of result.entities) {
        const id = this.normalizeGuid(String(row[fields.id] || ""));
        const element = String(row[fields.riskElement] || "").trim().toLowerCase();
        const rowBuGroupId = this.normalizeGuid(String(row[fields.businessUnitGroupLookup] || ""));
        const description = String(row[fields.description] || "").trim();

        if (!id || !element.includes(keyword)) {
          continue;
        }

        if (businessUnitGroupId && rowBuGroupId && rowBuGroupId !== businessUnitGroupId) {
          continue;
        }

        candidates.push({ id, element, rowBuGroupId, description });

        if (this.normalizeLookupLabel(description) === normalizedLabel) {
          return id;
        }

        if (description.toLowerCase().includes(label.toLowerCase())) {
          return id;
        }
      }

      if (candidates.length > 0) {
        return candidates[0].id;
      }
    } catch {
      return "";
    }

    return "";
  }

  private static parseOptionSetValue(value?: string): number | null {
    const text = (value || "").trim();
    if (!text) {
      return null;
    }

    const parsed = Number(text);
    if (!Number.isInteger(parsed)) {
      return null;
    }

    return parsed;
  }

  private static async resolveIncidentChoiceValues(
    context: ComponentFramework.Context<IInputs>,
    attributeName: string,
    values: string[]
  ): Promise<number[]> {
    if (!values || values.length === 0) {
      return [];
    }

    const parsedValues = await Promise.all(
      values.map(async (value) => {
        const asNumber = this.parseOptionSetValue(value);
        if (asNumber !== null) {
          return asNumber;
        }

        return this.getIncidentChoiceValueByLabel(context, attributeName, value);
      })
    );

    const unique = new Set<number>();
    for (const parsed of parsedValues) {
      if (parsed !== null) {
        unique.add(parsed);
      }
    }

    return Array.from(unique.values());
  }

  private static parseYesNoBoolean(value?: string): boolean | null {
    const text = (value || "").trim().toLowerCase();
    if (!text) {
      return null;
    }

    if (text === "yes") {
      return true;
    }

    if (text === "no") {
      return false;
    }

    return null;
  }

  private static async getIncidentChoiceValueByLabel(
    context: ComponentFramework.Context<IInputs>,
    attributeName: string,
    label: string
  ): Promise<number | null> {
    const normalizedLabel = (label || "").trim();
    if (!attributeName || !normalizedLabel) {
      return null;
    }

    const fields = NotificationOptionFields.stringMap;
    const query =
      `?$select=${fields.attributeValue}` +
      `&$filter=${fields.objectTypeCode} eq '${this.INCIDENT_OBJECT_TYPE_NAME}'` +
      ` and ${fields.attributeName} eq '${this.escapeODataText(attributeName)}'` +
      ` and ${fields.languageCode} eq ${this.ENGLISH_LANGUAGE_CODE}` +
      ` and ${fields.label} eq '${this.escapeODataText(normalizedLabel)}'` +
      "&$top=1";

    try {
      const result = await DataverseRepository.retrieveMultiple(
        context,
        NotificationOptionTables.stringMap,
        query
      );

      const rawValue = String(result.entities[0]?.[fields.attributeValue] || "").trim();
      const parsed = Number(rawValue);
      return Number.isInteger(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }

  private static parseRequiredDate(value?: string): Date | null {
    const raw = (value || "").trim();
    if (!raw) {
      return null;
    }

    const parsed = new Date(raw);
    if (Number.isNaN(parsed.getTime())) {
      return null;
    }

    return parsed;
  }

  private static getMalfunctionStart(firstNoticed?: string): string {
    const date = new Date();

    if (firstNoticed === "Yesterday") {
      date.setDate(date.getDate() - 1);
    } else if (firstNoticed === "Within 1 Week") {
      date.setDate(date.getDate() - 7);
    } else if (firstNoticed === "> 1 Week Ago") {
      date.setMonth(date.getMonth() - 1);
    }

    return date.toISOString();
  }

  private static normalizeGuid(id: string): string {
    return (id || "").replace(/[{}]/g, "").trim();
  }

  private static normalizeBusinessUnitForRisk(value: string): string {
    if (!value) {
      return "";
    }

    const normalized = value.toLowerCase();
    if (normalized === "g&p") {
      return "NG&NGLS";
    }

    if (normalized === "terminal") {
      return "Terminals";
    }

    return value;
  }

  private static isGuid(value: string): boolean {
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      value
    );
  }

  private static escapeODataText(value: string): string {
    return value.replace(/'/g, "''");
  }

  private static normalizeLookupLabel(value: string): string {
    return (value || "")
      .toLowerCase()
      .replace(/\s+/g, " ")
      .trim();
  }

}
