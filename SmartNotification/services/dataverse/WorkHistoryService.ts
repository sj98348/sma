import { IInputs } from "../../generated/ManifestTypes";
import { EquipmentItem } from "../../models/EquipmentModels";
import { SelectedLocation } from "../../models/LocationModels";
import { WorkHistoryApiService } from "./WorkHistoryApiService";

export type WorkHistoryType = "CORR" | "PREV";

export interface WorkHistoryOrder {
  id: string;
  workOrderNumber: string;
  createdOn: string;
  priority: string;
  description: string;
  workCenter: string;
  workType: string;
  status: string;
}

export interface WorkHistoryOperation {
  id: string;
  workOrderId: string;
  workOrderNumber: string;
  operation: string;
  description: string;
  crewSize: string;
  workCenter: string;
  duration: string;
  units: string;
  componentCount: string;
}

export interface WorkHistoryComponent {
  id: string;
  workOrderId: string;
  workOrderNumber: string;
  operation: string;
  component: string;
  description: string;
  quantity: string;
  uom: string;
  storageLocation: string;
}

export class WorkHistoryService {
  public static async getWorkOrders(
    context: ComponentFramework.Context<IInputs>,
    selectedLocation: SelectedLocation,
    equipment: EquipmentItem | null,
    historyType: WorkHistoryType
  ): Promise<WorkHistoryOrder[]> {
    const apiIdentifier = (
      equipment?.equipmentNumber ||
      equipment?.id ||
      selectedLocation.flocCode ||
      selectedLocation.id ||
      ""
    ).trim();

    if (!apiIdentifier) {
      return [];
    }

    const apiRows = await WorkHistoryApiService.getWorkOrdersFromApi(
      context,
      equipment ? "equipment" : "floc",
      apiIdentifier,
      historyType
    );

    return apiRows
      .map((row, index) => this.mapApiWorkOrder(row, index))
      .filter((row): row is WorkHistoryOrder => row !== null);
  }

  public static async getOperations(
    context: ComponentFramework.Context<IInputs>,
    workOrderId: string,
    workOrderNumber: string
  ): Promise<WorkHistoryOperation[]> {
    if (!workOrderNumber) {
      return [];
    }

    const normalizedWorkOrderId = this.normalizeGuid(workOrderId);
    const apiRows = await WorkHistoryApiService.getOperationsFromApi(
      context,
      workOrderNumber
    );

    return apiRows
      .map((row, index) =>
        this.mapApiOperation(row, index, normalizedWorkOrderId, workOrderNumber)
      )
      .filter((row): row is WorkHistoryOperation => row !== null);
  }

  public static async getComponents(
    context: ComponentFramework.Context<IInputs>,
    workOrderId: string,
    workOrderNumber: string,
    operationName: string
  ): Promise<WorkHistoryComponent[]> {
    if (!workOrderNumber) {
      return [];
    }

    const normalizedWorkOrderId = this.normalizeGuid(workOrderId);
    const apiRows = await WorkHistoryApiService.getComponentsFromApi(
      context,
      workOrderNumber
    );

    return apiRows
      .map((row, index) =>
        this.mapApiComponent(
          row,
          index,
          normalizedWorkOrderId,
          workOrderNumber,
          operationName
        )
      )
      .filter((row): row is WorkHistoryComponent => row !== null)
      .filter((row) => this.matchesOperation(row.operation, operationName));
  }

  private static mapApiWorkOrder(
    row: unknown,
    index: number
  ): WorkHistoryOrder | null {
    const safe = this.asObject(row);
    if (!safe) {
      return null;
    }

    const fallbackId = `api-order-${index}`;
    // Raw APIM field: Work_Order_Number
    const workOrderNum = this.getFirstStringFieldValue(safe, ["Work_Order_Number", "WorkOrderNumber", "Work Order #", "workOrderNumber", "msdyn_name"]);
    const id = workOrderNum || this.getFirstStringFieldValue(safe, ["id", "workOrderId"]) || fallbackId;

    return {
      id,
      workOrderNumber: workOrderNum || id,
      createdOn: this.getFirstStringFieldValue(safe, ["Created_On_Date", "Created On", "createdOn", "createdon"]),
      priority: this.getFirstStringFieldValue(safe, ["Priority", "priority"]),
      description: this.getFirstStringFieldValue(safe, ["Work_Short_Description", "Work Short Description", "description", "msdyn_primaryincidentdescription"]),
      workCenter: this.getFirstStringFieldValue(safe, ["Primary_Work_Center", "Primary Work Center", "Work_Center", "Work Center", "workCenter"]),
      workType: this.getFirstStringFieldValue(safe, ["Work_Type", "Work Type", "workType"]),
      status: this.getFirstStringFieldValue(safe, ["Status", "status", "statuscode"])
    };
  }

  private static mapApiOperation(
    row: unknown,
    index: number,
    workOrderId: string,
    workOrderNumber: string
  ): WorkHistoryOperation | null {
    const safe = this.asObject(row);
    if (!safe) {
      return null;
    }

    // Raw APIM field: Operation (used both as ID and display value)
    const operationNum = this.getFirstStringFieldValue(safe, ["Operation", "Operation_Number", "Operation #", "operation"]);

    return {
      id: operationNum || `${workOrderId}-${index}`,
      workOrderId,
      workOrderNumber: this.getFirstStringFieldValue(safe, ["Work_Order_Number", "WorkOrderNumber", "Work Order Number", "workOrderNumber"]) || workOrderNumber,
      operation: operationNum || `Operation ${index + 1}`,
      description: this.getFirstStringFieldValue(safe, ["Operation_Short_Text", "Operation Short Text", "description", "msdyn_description"]),
      crewSize: this.getFirstStringFieldValue(safe, ["Crew_Size", "Crew Size", "crewSize"]),
      workCenter: this.getFirstStringFieldValue(safe, ["Work_Center", "Work Center", "Primary_Work_Center", "workCenter"]),
      duration: this.getFirstStringFieldValue(safe, ["Duration", "duration"]),
      units: this.getFirstStringFieldValue(safe, ["Duration_Units", "Duration Units", "units", "UOM"]),
      componentCount: this.getFirstStringFieldValue(safe, ["Component_Count", "Component Count", "componentCount"])
    };
  }

  private static mapApiComponent(
    row: unknown,
    index: number,
    workOrderId: string,
    workOrderNumber: string,
    operationName: string
  ): WorkHistoryComponent | null {
    const safe = this.asObject(row);
    if (!safe) {
      return null;
    }

    // Raw APIM fields: Component, Operation, Component_Description, Required_Quantity, Required_Quantity_Units, Storage_Location
    const componentNum = this.getFirstStringFieldValue(safe, ["Component", "Component_Number", "component"]);
    const operationVal = this.getFirstStringFieldValue(safe, ["Operation", "Operation_Number", "operation"]) || operationName;

    return {
      id: componentNum || `${workOrderId}-component-${index}`,
      workOrderId,
      workOrderNumber: this.getFirstStringFieldValue(safe, ["Work_Order_Number", "WorkOrderNumber", "Work Order Number"]) || workOrderNumber,
      operation: operationVal,
      component: componentNum || `Component ${index + 1}`,
      description: this.getFirstStringFieldValue(safe, ["Component_Description", "Component Description", "description"]),
      quantity: this.getFirstStringFieldValue(safe, ["Required_Quantity", "Required Quantity", "Qty", "quantity"]),
      uom: this.getFirstStringFieldValue(safe, ["Required_Quantity_Units", "Required Quantity Units", "UOM", "uom"]),
      storageLocation: this.getFirstStringFieldValue(safe, ["Storage_Location", "Storage Location", "storageLocation"])
    };
  }

  private static matchesOperation(componentOperation: string, selectedOperation: string): boolean {
    const normalizedComponentOperation = this.normalizeOperationValue(componentOperation);
    const normalizedSelectedOperation = this.normalizeOperationValue(selectedOperation);

    if (!normalizedSelectedOperation || !normalizedComponentOperation) {
      return true;
    }

    return normalizedComponentOperation === normalizedSelectedOperation;
  }

  private static normalizeOperationValue(value: string): string {
    return (value || "")
      .replace(/^OP\s*:?\s*/i, "")
      .replace(/^0+/, "")
      .trim()
      .toLowerCase();
  }

  private static asObject(value: unknown): Record<string, unknown> | null {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      return null;
    }

    return value as Record<string, unknown>;
  }

  private static getFirstStringFieldValue(
    source: Record<string, unknown>,
    keys: string[]
  ): string {
    // Build a normalised lookup map once: lowercase + underscores→spaces both ways.
    const normalMap: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(source)) {
      normalMap[k.toLowerCase().replace(/_/g, " ")] = v;
      normalMap[k.toLowerCase().replace(/ /g, "_")] = v;
      normalMap[k.toLowerCase()] = v;
    }

    for (const key of keys) {
      const norm = key.toLowerCase();
      const normSpace = norm.replace(/_/g, " ");
      const normUnder = norm.replace(/ /g, "_");
      const value = normalMap[norm] ?? normalMap[normSpace] ?? normalMap[normUnder];
      if (typeof value === "string" && value.trim()) {
        return value.trim();
      }
      if (typeof value === "number" || typeof value === "boolean") {
        return String(value);
      }
    }

    return "";
  }

  private static firstNonEmpty(...values: string[]): string {
    return values.find((value) => value && value.trim().length > 0)?.trim() || "";
  }

  private static normalizeGuid(value: string): string {
    return value.replace(/[{}]/g, "").trim().toLowerCase();
  }
}