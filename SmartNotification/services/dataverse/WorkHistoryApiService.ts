import { IInputs } from "../../generated/ManifestTypes";
import { EnvironmentVariableService } from "./EnvironmentVariableService";

export interface WorkOrderApiResponse {
  success?: boolean;
  data?: unknown;
  items?: unknown[];
  workOrders?: unknown[];
  error?: string;
}

interface WorkHistoryApiConfiguration {
  workOrderListUrl?: string;
  workOrderListApiKey?: string;
  workOrderOperationUrl?: string;
  workOrderOperationApiKey?: string;
  workOrderComponentUrl?: string;
  workOrderComponentApiKey?: string;
}

/**
 * WorkHistoryApiService - Direct API calls for Work Order History
 * Replaces Power Automate flows with direct REST API calls to external endpoints
 * Supports both APIM (Azure API Management) and direct API endpoints
 */
export class WorkHistoryApiService {
  private static readonly WORK_ORDER_LIST_URL_SCHEMA = "ngmm_GET_WorkOrdersByEquipmentOrFLOC_URI";
  private static readonly WORK_ORDER_LIST_KEY_SCHEMA = "ngmm_GET_WorkOrdersByEquipmentOrFLOC_URIKey";
  private static readonly OPERATIONS_URL_SCHEMA = "ngmm_GET_OperationsByWorkOrder_URI";
  private static readonly OPERATIONS_KEY_SCHEMA = "ngmm_GET_OperationsByWoxxxrkOrder_URIKey";
  private static readonly OPERATIONS_KEY_SCHEMA_FALLBACK = "ngmm_GET_OperationsByWorkOrder_URIKey";
  private static readonly COMPONENTS_URL_SCHEMA = "ngmm_GET_ComponentsByWorkOrder_URI";
  private static readonly COMPONENTS_KEY_SCHEMA = "ngmm_GET_ComponentsByWorkOrder_URIKey";

  /**
   * Fetch work orders for equipment or functional location
   * @param context PCF context
   * @param selectionMode "equipment" or "floc"
   * @param identifier Equipment ID or Functional Location Code
   * @param historyType "CORR" for active or "PREV" for completed
   * @returns Array of work order data
   */
  public static async getWorkOrdersFromApi(
    context: ComponentFramework.Context<IInputs>,
    selectionMode: "equipment" | "floc",
    identifier: string,
    historyType: "CORR" | "PREV" = "CORR"
  ): Promise<unknown[]> {
    const normalizedIdentifier = (identifier || "").trim();
    if (!normalizedIdentifier) {
      return [];
    }

    const config = await this.getWorkHistoryApiConfiguration(context);
    const listUrl = (config.workOrderListUrl || "").trim();

    if (!listUrl) {
      return [];
    }

    const payload = await this.callWorkHistoryApi(
      listUrl,
      config.workOrderListApiKey || "",
      normalizedIdentifier,
      selectionMode,
      historyType,
      historyType
    );

    return this.extractWorkOrders(payload);
  }

  /**
   * Fetch operations for a specific work order
   * @param context PCF context
   * @param workOrderId Work Order ID
   * @param workOrderNumber Work Order Number (for logging)
   * @returns Array of operation data
   */
  public static async getOperationsFromApi(
    context: ComponentFramework.Context<IInputs>,
    workOrderNumber: string
  ): Promise<unknown[]> {
    const normalizedWorkOrderNumber = (workOrderNumber || "").trim();
    if (!normalizedWorkOrderNumber) {
      return [];
    }

    const config = await this.getWorkHistoryApiConfiguration(context);
    const operationUrl = (config.workOrderOperationUrl || "").trim();

    if (!operationUrl) {
      return [];
    }

    const payload = await this.callWorkHistoryApi(
      operationUrl,
      config.workOrderOperationApiKey || "",
      normalizedWorkOrderNumber
    );

    return this.extractOperations(payload);
  }

  /**
   * Fetch components for a specific work order
   * @param context PCF context
   * @param workOrderId Work Order ID
   * @returns Array of component data
   */
  public static async getComponentsFromApi(
    context: ComponentFramework.Context<IInputs>,
    workOrderNumber: string
  ): Promise<unknown[]> {
    const normalizedWorkOrderNumber = (workOrderNumber || "").trim();
    if (!normalizedWorkOrderNumber) {
      return [];
    }

    const config = await this.getWorkHistoryApiConfiguration(context);
    const componentUrl = (config.workOrderComponentUrl || "").trim();

    if (!componentUrl) {
      return [];
    }

    const payload = await this.callWorkHistoryApi(
      componentUrl,
      config.workOrderComponentApiKey || "",
      normalizedWorkOrderNumber
    );

    return this.extractComponents(payload);
  }

  /**
   * Retrieve Work History API configuration from Dataverse
   * Configuration stored as JSON in ngmm_configsettings table
   */
  private static async getWorkHistoryApiConfiguration(
    context: ComponentFramework.Context<IInputs>
  ): Promise<WorkHistoryApiConfiguration> {
    try {
      const workOrderListUrl = await EnvironmentVariableService.getValue(
        context,
        this.WORK_ORDER_LIST_URL_SCHEMA,
        ""
      );
      const workOrderListApiKey = await EnvironmentVariableService.getValue(
        context,
        this.WORK_ORDER_LIST_KEY_SCHEMA,
        ""
      );

      const workOrderOperationUrl = await EnvironmentVariableService.getValue(
        context,
        this.OPERATIONS_URL_SCHEMA,
        ""
      );
      let workOrderOperationApiKey = await EnvironmentVariableService.getValue(
        context,
        this.OPERATIONS_KEY_SCHEMA,
        ""
      );

      // Keep compatibility if the environment variable was created without the typo.
      if (!workOrderOperationApiKey) {
        workOrderOperationApiKey = await EnvironmentVariableService.getValue(
          context,
          this.OPERATIONS_KEY_SCHEMA_FALLBACK,
          ""
        );
      }

      const workOrderComponentUrl = await EnvironmentVariableService.getValue(
        context,
        this.COMPONENTS_URL_SCHEMA,
        ""
      );
      const workOrderComponentApiKey = await EnvironmentVariableService.getValue(
        context,
        this.COMPONENTS_KEY_SCHEMA,
        ""
      );

      return {
        workOrderListUrl,
        workOrderListApiKey,
        workOrderOperationUrl,
        workOrderOperationApiKey,
        workOrderComponentUrl,
        workOrderComponentApiKey
      };
    } catch {
      return {};
    }
  }

  /**
   * Make direct API call to Work History endpoint
   * Supports multiple authentication header patterns
   */
  private static async callWorkHistoryApi(
    endpointUrl: string,
    apiKey: string,
    inputValue: string,
    selectionMode?: "equipment" | "floc",
    historyType?: "CORR" | "PREV",
    secondaryPathSegment?: string
  ): Promise<unknown> {
    const baseUrl = (endpointUrl || "").trim();
    if (!baseUrl) {
      return null;
    }

    const normalizedBaseUrl = baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`;
    const encodedInput = encodeURIComponent(inputValue);
    const encodedSecondarySegment = secondaryPathSegment
      ? `/${encodeURIComponent(secondaryPathSegment)}`
      : "";
    const getUrl = `${normalizedBaseUrl}${encodedInput}${encodedSecondarySegment}`;
    const authHeaderCandidates: Record<string, string>[] = [];

    if (apiKey) {
      authHeaderCandidates.push({
        "Dataverse-Apim-Azure-Key": apiKey,
        "Cache-Control": "no-cache"
      });
      authHeaderCandidates.push({ "Api-Key": apiKey });
      authHeaderCandidates.push({ "Ocp-Apim-Subscription-Key": apiKey });
      authHeaderCandidates.push({ "x-api-key": apiKey });
      authHeaderCandidates.push({ Authorization: `Bearer ${apiKey}` });
    } else {
      authHeaderCandidates.push({});
    }

    try {
      // Attempt GET request
      for (const authHeaders of authHeaderCandidates) {
        const getResponse = await fetch(getUrl, {
          method: "GET",
          credentials: "omit",
          headers: {
            Accept: "application/json",
            ...authHeaders
          }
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
      }

      // Attempt POST request if GET fails
      for (const authHeaders of authHeaderCandidates) {
        const postResponse = await fetch(baseUrl, {
          method: "POST",
          credentials: "omit",
          headers: {
            Accept: "application/json",
            "Content-Type": "application/json",
            ...authHeaders
          },
          body: JSON.stringify({
            workOrderId: inputValue,
            equipmentId: inputValue,
            flocCode: inputValue,
            id: inputValue,
            value: inputValue,
            selectionMode,
            historyType,
            workType: historyType
          })
        });

        if (postResponse.ok) {
          const postText = await postResponse.text();
          if (!postText || !postText.trim()) {
            return null;
          }

          try {
            return JSON.parse(postText);
          } catch {
            return postText;
          }
        }
      }

      return null;
    } catch {
      return null;
    }
  }

  private static getArrayField(
    safe: Record<string, unknown>,
    ...keys: string[]
  ): unknown[] {
    const lowerMap: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(safe)) {
      lowerMap[k.toLowerCase()] = v;
    }

    for (const key of keys) {
      const val = lowerMap[key.toLowerCase()];
      if (Array.isArray(val)) {
        return val;
      }
    }

    return [];
  }

  private static extractWorkOrders(payload: unknown): unknown[] {
    if (!payload) return [];
    if (Array.isArray(payload)) return payload;
    if (typeof payload !== "object") return [];

    return this.getArrayField(
      payload as Record<string, unknown>,
      "workorders",
      "items",
      "data",
      "orders"
    );
  }

  private static extractOperations(payload: unknown): unknown[] {
    if (!payload) return [];
    if (Array.isArray(payload)) return payload;
    if (typeof payload !== "object") return [];

    return this.getArrayField(
      payload as Record<string, unknown>,
      "operations",
      "tasks",
      "servicetasks",
      "items",
      "data"
    );
  }

  private static extractComponents(payload: unknown): unknown[] {
    if (!payload) return [];
    if (Array.isArray(payload)) return payload;
    if (typeof payload !== "object") return [];

    return this.getArrayField(
      payload as Record<string, unknown>,
      "components",
      "workorderproducts",
      "products",
      "items",
      "data"
    );
  }
}
