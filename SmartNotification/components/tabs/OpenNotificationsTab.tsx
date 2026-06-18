import * as React from "react";
import { Spinner } from "@fluentui/react";
import { IInputs } from "../../generated/ManifestTypes";
import { EquipmentItem } from "../../models/EquipmentModels";
import { SelectedLocation } from "../../models/LocationModels";
import {
  NotificationOpenSummary,
  NotificationService
} from "../../services/dataverse/NotificationService";

interface Props {
  context: ComponentFramework.Context<IInputs>;
  equipment: EquipmentItem | null;
  selectedLocation: SelectedLocation;
  onBack: () => void;
  onHome: () => void;
}

export const OpenNotificationsTab = ({
  context,
  equipment,
  selectedLocation,
  onBack,
  onHome
}: Props) => {
  const [isLoading, setIsLoading] = React.useState(true);
  const [count, setCount] = React.useState(0);
  const [notifications, setNotifications] = React.useState<NotificationOpenSummary[]>([]);

  React.useEffect(() => {
    let cancelled = false;

    const loadNotifications = async () => {
      setIsLoading(true);

      try {
        const [loadedCount, loadedNotifications] = await Promise.all([
          NotificationService.getOpenNotificationCount(context, selectedLocation, equipment),
          NotificationService.getOpenNotificationDetails(
            context,
            selectedLocation,
            equipment,
            25
          )
        ]);

        if (!cancelled) {
          setCount(loadedCount);
          setNotifications(loadedNotifications);
        }
      } catch {
        if (!cancelled) {
          setCount(0);
          setNotifications([]);
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    };

    void loadNotifications();

    return () => {
      cancelled = true;
    };
  }, [context, equipment, selectedLocation]);

  const targetName =
    equipment?.sortField ||
    equipment?.equipmentNumber ||
    selectedLocation.name ||
    selectedLocation.flocCode ||
    "Selected Asset";

  return (
    <div className="pcf-page more-info-screen">
      <div className="pcf-header more-info-header">
        <button className="pcf-header-button back" onClick={onBack} title="Back">
          {"<"}
        </button>

        <div className="pcf-header-content">
          <div className="pcf-header-title">More Info</div>
          <div className="pcf-header-subtitle">Open Notifications: {targetName}</div>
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
          <div className="more-info-summary-title">Open Notifications</div>
          <div className="more-info-summary-subtitle">
            {isLoading ? "Loading..." : `${count} record${count === 1 ? "" : "s"}`}
          </div>
        </div>

        {isLoading ? (
          <div className="more-info-loading-wrap">
            <Spinner label="Loading open notifications..." />
          </div>
        ) : notifications.length === 0 ? (
          <div className="more-info-empty-state">
            No open notifications found for {targetName}.
          </div>
        ) : (
          <div className="create-open-notification-list more-info-card-list">
            {notifications.map((item) => (
              <div className="create-open-notification-item" key={item.id || item.ticketNumber}>
                <div className="create-open-notification-main">
                  <div className="create-open-notification-heading">
                    {item.ticketNumber || "Notification"}
                  </div>
                  <div className="create-open-notification-title">
                    {item.title || "No title provided"}
                  </div>
                  <div className="create-open-notification-date">
                    {formatDate(item.createdOn)}
                  </div>
                  <div className="create-open-notification-meta">
                    {item.createdBy || "Unknown creator"}
                  </div>
                  <div className="create-open-notification-long-label">Long Description</div>
                  <div className="create-open-notification-long-text">
                    {item.longText || "-"}
                  </div>
                </div>

                <div className="create-open-notification-status">{item.status || "Open"}</div>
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

  return parsed.toLocaleString();
};