import * as React from "react";
import { Spinner } from "@fluentui/react";
import { IInputs } from "../../generated/ManifestTypes";
import { EquipmentItem } from "../../models/EquipmentModels";
import { SelectedLocation } from "../../models/LocationModels";
import {
  WorkHistoryComponent,
  WorkHistoryOperation,
  WorkHistoryOrder,
  WorkHistoryService,
  WorkHistoryType
} from "../../services/dataverse/WorkHistoryService";

interface Props {
  context: ComponentFramework.Context<IInputs>;
  equipment: EquipmentItem | null;
  selectedLocation: SelectedLocation;
  onBack: () => void;
  onHome: () => void;
}

export const WorkHistoryTab = ({
  context,
  equipment,
  selectedLocation,
  onBack,
  onHome
}: Props) => {
  const [historyType, setHistoryType] = React.useState<WorkHistoryType>("CORR");
  const [isLoading, setIsLoading] = React.useState(true);
  const [status, setStatus] = React.useState("");
  const [orders, setOrders] = React.useState<WorkHistoryOrder[]>([]);
  const [operations, setOperations] = React.useState<WorkHistoryOperation[]>([]);
  const [components, setComponents] = React.useState<WorkHistoryComponent[]>([]);
  const [selectedOrder, setSelectedOrder] = React.useState<WorkHistoryOrder | null>(null);
  const [selectedOperation, setSelectedOperation] = React.useState<WorkHistoryOperation | null>(null);
  const [expandedOrderId, setExpandedOrderId] = React.useState<string | null>(null);
  const [expandedOperationId, setExpandedOperationId] = React.useState<string | null>(null);
  const [orderCanExpandMap, setOrderCanExpandMap] = React.useState<Record<string, boolean>>({});
  const [operationCanExpandMap, setOperationCanExpandMap] = React.useState<Record<string, boolean>>({});

  const targetName =
    selectedLocation.name ||
    selectedLocation.flocCode ||
    equipment?.sortField ||  
    equipment?.equipmentNumber ||
    "Selected Asset";

  const sortData =
    equipment?.sortField ||
    equipment?.equipmentNumber ||
    selectedLocation.flocCode ||
    selectedLocation.name ||
    "-";

  const loadOrders = React.useCallback(async () => {
    setIsLoading(true);
    setStatus("");

    try {
      const loadedOrders = await WorkHistoryService.getWorkOrders(
        context,
        selectedLocation,
        equipment,
        historyType
      );

      setOrders(loadedOrders);
      setOperations([]);
      setComponents([]);
      setSelectedOrder(null);
      setSelectedOperation(null);
      setExpandedOrderId(null);
      setExpandedOperationId(null);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown error";
      setOrders([]);
      setStatus(`Unable to load work history: ${message}`);
    } finally {
      setIsLoading(false);
    }
  }, [context, equipment, historyType, selectedLocation]);

  React.useEffect(() => {
    void loadOrders();
  }, [loadOrders]);

  React.useEffect(() => {
    let cancelled = false;

    const hydrateOrderExpansionAvailability = async () => {
      if (orders.length === 0) {
        setOrderCanExpandMap({});
        return;
      }

      const entries = await Promise.all(
        orders.map(async (order) => {
          try {
            const loadedOperations = await WorkHistoryService.getOperations(
              context,
              order.id,
              order.workOrderNumber
            );

            const hasComponents = loadedOperations.some((operation) =>
              hasComponentsFromCount(operation.componentCount)
            );

            return [order.id, hasComponents] as const;
          } catch {
            return [order.id, false] as const;
          }
        })
      );

      if (!cancelled) {
        setOrderCanExpandMap(Object.fromEntries(entries));
      }
    };

    void hydrateOrderExpansionAvailability();

    return () => {
      cancelled = true;
    };
  }, [context, orders]);

  const toggleExpandOrder = async (order: WorkHistoryOrder) => {
    if (expandedOrderId === order.id) {
      setExpandedOrderId(null);
      setExpandedOperationId(null);
      setSelectedOrder(null);
      setSelectedOperation(null);
      setOperations([]);
      setComponents([]);
      return;
    }

    setIsLoading(true);
    setStatus("");

    try {
      const loadedOperations = await WorkHistoryService.getOperations(
        context,
        order.id,
        order.workOrderNumber
      );

      setExpandedOrderId(order.id);
      setExpandedOperationId(null);
      setSelectedOrder(order);
      setSelectedOperation(null);
      setOperations(loadedOperations);
      setOperationCanExpandMap(
        Object.fromEntries(
          loadedOperations.map((operation) => [
            operation.id,
            hasComponentsFromCount(operation.componentCount)
          ])
        )
      );
      setComponents([]);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown error";
      setStatus(`Unable to load operations: ${message}`);
      setExpandedOrderId(null);
      setExpandedOperationId(null);
      setSelectedOrder(null);
      setSelectedOperation(null);
      setOperations([]);
      setOperationCanExpandMap({});
      setComponents([]);
    } finally {
      setIsLoading(false);
    }
  };

  const toggleExpandOperation = async (operation: WorkHistoryOperation) => {
    if (expandedOperationId === operation.id) {
      setExpandedOperationId(null);
      setSelectedOperation(null);
      setComponents([]);
      return;
    }

    if (!selectedOrder) {
      return;
    }

    setIsLoading(true);
    setStatus("");

    try {
      const loadedComponents = await WorkHistoryService.getComponents(
        context,
        selectedOrder.id,
        selectedOrder.workOrderNumber,
        operation.operation
      );

      setExpandedOperationId(operation.id);
      setSelectedOperation(operation);
      setComponents(loadedComponents);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown error";
      setStatus(`Unable to load components: ${message}`);
      setExpandedOperationId(null);
      setSelectedOperation(null);
      setComponents([]);
    } finally {
      setIsLoading(false);
    }
  };

  const showingOrders = !selectedOrder;
  const showingOperations = Boolean(selectedOrder) && !selectedOperation;
  const showingComponents = Boolean(selectedOrder) && Boolean(selectedOperation);

  const sectionTitle = showingOrders
    ? "Work Orders"
    : showingOperations
      ? "Operations"
      : "Components";

  const handleBackLevel = () => {
    if (showingComponents) {
      setExpandedOperationId(null);
      setSelectedOperation(null);
      setComponents([]);
      return;
    }

    if (showingOperations) {
      setExpandedOrderId(null);
      setExpandedOperationId(null);
      setSelectedOrder(null);
      setSelectedOperation(null);
      setOperations([]);
      setComponents([]);
    }
  };

  return (
    <div className="pcf-page more-info-screen">
      <div className="pcf-header more-info-header">
        <button className="pcf-header-button back" onClick={onBack} title="Back">
          {"<"}
        </button>

        <div className="pcf-header-content">
          <div className="pcf-header-title">More Info</div>
          <div className="pcf-header-subtitle">Work History: {targetName}</div>
        </div>

        <button className="pcf-header-button home" onClick={onHome} title="Home">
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

      <div className="pcf-content more-info-content">
        <div className="more-info-summary-card">
          <div className="more-info-summary-title">Work History:</div>
          <div className="more-info-summary-subtitle">{sortData}</div>
        </div>

        <div className="work-history-level-row">
          <div className="work-history-level-left">
            <button
              type="button"
              className="work-history-level-back"
              onClick={handleBackLevel}
              disabled={showingOrders}
            >
              &lt;
            </button>
            <span className="work-history-level-title">{sectionTitle}</span>
          </div>

          {showingOrders && (
            <div className="work-history-type-row" role="radiogroup" aria-label="Work history type">
              <span className="work-history-type-label">Type</span>
              <label className="work-history-type-option">
                <input
                  type="radio"
                  name="workHistoryType"
                  checked={historyType === "CORR"}
                  onChange={() => setHistoryType("CORR")}
                />
                <span>CORR</span>
              </label>
              <label className="work-history-type-option">
                <input
                  type="radio"
                  name="workHistoryType"
                  checked={historyType === "PREV"}
                  onChange={() => setHistoryType("PREV")}
                />
                <span>PREV</span>
              </label>
            </div>
          )}
        </div>

        {isLoading ? (
          <div className="more-info-loading-wrap">
            <Spinner label="Loading work history..." />
          </div>
        ) : status ? (
          <div className="more-info-empty-state">{status}</div>
        ) : showingOrders ? (
          orders.length === 0 ? (
            <div className="more-info-empty-state">No {historyType} work orders found.</div>
          ) : (
            <div className="work-history-card-list">
              {orders.map((order) => (
                <div className="work-history-card" key={order.id || order.workOrderNumber}>
                  <div className="work-history-card-header">
                    <div className="work-history-card-title-row">
                      {order.description || order.workOrderNumber || "-"}
                    </div>
                    {orderCanExpandMap[order.id] ? (
                      <button
                        className="work-history-expand-button"
                        onClick={() => void toggleExpandOrder(order)}
                        title={expandedOrderId === order.id ? "Collapse" : "Expand"}
                        type="button"
                      >
                        &gt;
                      </button>
                    ) : (
                      <span className="work-history-expand-placeholder" aria-hidden="true" />
                    )}
                  </div>

                  <div className="work-history-meta-row-two-col">
                    <div className="work-history-meta-line">WO#: {order.workOrderNumber || "-"}</div>
                    <div className="work-history-meta-line">Created: {formatDate(order.createdOn) || "-"}</div>
                  </div>

                  <div className="work-history-meta-row-two-col">
                    <div className="work-history-meta-line">Priority: {order.priority || "-"}</div>
                    <div className="work-history-meta-line">Type: {order.workType || "-"}</div>
                  </div>

                  <div className="work-history-meta-line">Work Center: {order.workCenter || "-"}</div>
                </div>
              ))}
            </div>
          )
        ) : showingOperations ? (
          operations.length === 0 ? (
            <div className="more-info-empty-state">
              No operations found for {selectedOrder?.workOrderNumber || "the selected work order"}.
            </div>
          ) : (
            <div className="work-history-card-list">
              {operations.map((operation) => (
                <div className="work-history-card" key={operation.id}>
                  <div className="work-history-card-header">
                    <div className="work-history-card-title-row">
                      {operation.description || operation.operation || "-"}
                    </div>
                    {operationCanExpandMap[operation.id] ? (
                      <button
                        className="work-history-expand-button"
                        onClick={() => void toggleExpandOperation(operation)}
                        title={expandedOperationId === operation.id ? "Collapse" : "Expand"}
                        type="button"
                      >
                        &gt;
                      </button>
                    ) : (
                      <span className="work-history-expand-placeholder" aria-hidden="true" />
                    )}
                  </div>

                  <div className="work-history-meta-line">OP: {operation.operation || "-"}</div>

                  <div className="work-history-meta-row-two-col">
                    <div className="work-history-meta-line">Crew Size: {operation.crewSize || "-"}</div>
                    <div className="work-history-meta-line">Work Center: {operation.workCenter || "-"}</div>
                  </div>

                  <div className="work-history-meta-line">Duration(h): {operation.duration || "-"}</div>
                </div>
              ))}
            </div>
          )
        ) : components.length === 0 ? (
          <div className="more-info-empty-state">
            No components found for {selectedOperation?.operation || "the selected operation"}.
          </div>
        ) : (
          <div className="work-history-card-list">
            {components.map((component) => (
              <div className="work-history-card" key={component.id}>
                <div className="work-history-card-header">
                  <div className="work-history-card-title-row">
                    {component.description || component.component || "-"}
                  </div>
                </div>

                <div className="work-history-meta-row-two-col">
                  <div className="work-history-meta-line">Component: {component.component || "-"}</div>
                  <div className="work-history-meta-line">Storage Location: {component.storageLocation || "-"}</div>
                </div>

                <div className="work-history-meta-row-two-col">
                  <div className="work-history-meta-line">Quantity: {component.quantity || "-"}</div>
                  <div className="work-history-meta-line">UOM: {component.uom || "-"}</div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

const formatDate = (value: string): string => {
  if (!value) {
    return "";
  }

  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return value;
  }

  return parsed.toLocaleDateString("en-US");
};

const hasComponentsFromCount = (value: string): boolean => {
  const normalized = (value || "").trim();
  if (!normalized) {
    return false;
  }

  const parsed = Number(normalized);
  if (Number.isFinite(parsed)) {
    return parsed > 0;
  }

  return /yes|true|has/i.test(normalized);
};
