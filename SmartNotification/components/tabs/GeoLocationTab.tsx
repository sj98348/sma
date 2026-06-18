import * as React from "react";
import { useEffect, useRef, useState } from "react";
import {
  PrimaryButton,
  Dropdown,
  IDropdownOption,
  ChoiceGroup,
  IChoiceGroupOption
} from "@fluentui/react";

import { IInputs } from "../../generated/ManifestTypes";
import { EquipmentItem } from "../../models/EquipmentModels";
import { SelectedLocation } from "../../models/LocationModels";
import { FlocLocationService } from "../../services/dataverse/FlocLocationService";
import { GeoEquipmentService } from "../../services/dataverse/GeoEquipmentService";
import { UserPrimaryFlocService } from "../../services/dataverse/UserPrimaryFlocService";
import { AzureMapPin, AzureMapView } from "../maps/AzureMapView";
import {
  ActionDialog,
  executeActionDialogSelection,
  useActionDialogState
} from "../popup/ActionDialog";

interface Props {
  context: ComponentFramework.Context<IInputs>;
  dataset: ComponentFramework.PropertyTypes.DataSet;
  selectedLocation: SelectedLocation;
  onNewNotification: (equipment: EquipmentItem) => void;
  onOpenNotifications: (equipment: EquipmentItem) => void;
  onWorkHistory: (equipment: EquipmentItem) => void;
  onEquipmentDetails: (equipment: EquipmentItem) => void;
  onFlocDetails: (equipment: EquipmentItem) => void;
  onCogniteDocuments?: (equipment: EquipmentItem) => void;
  onBack: () => void;
}

const categoryOptions: IDropdownOption[] = [
  { key: "Auxilaries", text: "Auxilaries" },
  { key: "Electrical", text: "Electrical" },
  { key: "Marine", text: "Marine" },
  { key: "Mechanical", text: "Mechanical" },
  { key: "Rotating", text: "Rotating" },
  { key: "Safety and Control", text: "Safety and Control" }
];

const radiusOptions: IChoiceGroupOption[] = [
  { key: "10", text: "10" },
  { key: "50", text: "50" },
  { key: "100", text: "100" },
  { key: "300", text: "300" }
];

interface GeoLocationStateCache {
  locationKey: string;
  latitude: number;
  longitude: number;
  selectedCategory: string;
  selectedRadius: string;
  status: string;
  equipmentList: EquipmentItem[];
  pinnedEquipmentIds: string[];
  isMapExpanded: boolean;
  selectedEquipmentId: string;
  hoveredEquipmentId: string;
}

const getLocationKey = (selectedLocation: SelectedLocation): string => {
  return String(
    selectedLocation.flocCode || selectedLocation.id || selectedLocation.name || ""
  )
    .trim()
    .toLowerCase();
};

export const GeoLocationTab = ({
  context,
  dataset,
  selectedLocation,
  onNewNotification,
  onOpenNotifications,
  onWorkHistory,
  onEquipmentDetails,
  onFlocDetails,
  onCogniteDocuments,
  onBack
}: Props) => {
  const locationKey = getLocationKey(selectedLocation);
  const [latitude, setLatitude] = useState<number>(0);
  const [longitude, setLongitude] = useState<number>(0);

  const [selectedCategory, setSelectedCategory] = useState<string>(
    ""
  );
  const [selectedRadius, setSelectedRadius] = useState<string>(
    "10"
  );
  const [status, setStatus] = useState("Loading location...");
  const [equipmentList, setEquipmentList] = useState<EquipmentItem[]>(
    []
  );
  const [pinnedEquipmentIds, setPinnedEquipmentIds] = useState<string[]>(
    []
  );
  const [isMapExpanded, setIsMapExpanded] = useState(false);
  const [selectedEquipmentId, setSelectedEquipmentId] = useState(
    ""
  );
  const [hoveredEquipmentId, setHoveredEquipmentId] = useState(
    ""
  );
  const equipmentRowRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const [flocDisplayName, setFlocDisplayName] = useState<string>(
    selectedLocation.name || "Location Not Selected"
  );
  const {
    selectedEquipment,
    selectedAction,
    showActionDialog,
    setSelectedAction,
    openActionDialog,
    closeActionDialog
  } = useActionDialogState();

  useEffect(() => {
    loadInitialLocation();
  }, [selectedLocation.latitude, selectedLocation.longitude]);

  useEffect(() => {
    const loadFlocDisplayName = async () => {
      try {
        const savedFlocCode =
          await UserPrimaryFlocService.getUserPrimaryFlocCode(context);

        if (!savedFlocCode) {
          setFlocDisplayName(selectedLocation.name || "Location Not Selected");
          return;
        }

        const matchedLocation = await FlocLocationService.getLocationByFlocCode(
          context,
          savedFlocCode
        );

        setFlocDisplayName(
          matchedLocation?.flocName ||
            matchedLocation?.name ||
            savedFlocCode ||
            selectedLocation.name ||
            "Location Not Selected"
        );
      } catch {
        setFlocDisplayName(selectedLocation.name || "Location Not Selected");
      }
    };

    loadFlocDisplayName();
  }, [context, selectedLocation.name]);

  const isValidCoordinate = (
    latitudeValue?: number,
    longitudeValue?: number
  ): boolean => {
    return Boolean(
      latitudeValue &&
        longitudeValue &&
        latitudeValue !== 0 &&
        longitudeValue !== 0
    );
  };

  const loadInitialLocation = async () => {
    try {
      if (
        isValidCoordinate(
          selectedLocation.latitude,
          selectedLocation.longitude
        )
      ) {
        setLatitude(selectedLocation.latitude as number);
        setLongitude(selectedLocation.longitude as number);
        setStatus("");
        return;
      }

      const position = await UserPrimaryFlocService.getCurrentPosition();

      if (isValidCoordinate(position.latitude, position.longitude)) {
        setLatitude(position.latitude);
        setLongitude(position.longitude);
        setStatus("");
        return;
      }

      setStatus("Getting your location... please try again in a moment.");
    } catch {
      setStatus("Getting your location... please try again in a moment.");
    }
  };

  const useCurrentLocation = async () => {
    try {
      setStatus("Getting current location...");

      const position = await UserPrimaryFlocService.getCurrentPosition();

      if (!isValidCoordinate(position.latitude, position.longitude)) {
        setStatus("Getting your location... please try again in a moment.");
        return;
      }

      setLatitude(position.latitude);
      setLongitude(position.longitude);
      setEquipmentList([]);
      setPinnedEquipmentIds([]);
      setSelectedEquipmentId("");
      setStatus("");
    } catch {
      setStatus("Getting your location... please try again in a moment.");
    }
  };

  const findEquipment = async () => {
    try {
      if (!isValidCoordinate(latitude, longitude)) {
        setStatus("Getting your location... please try again in a moment.");
        return;
      }

      setStatus("Finding equipment...");
      setPinnedEquipmentIds([]);

      const returnedEquipment =
        await GeoEquipmentService.findEquipmentNearLocation(context, {
          latitude,
          longitude,
          radiusFeet: Number(selectedRadius),
          equipmentCategory: selectedCategory
        });

      setEquipmentList(returnedEquipment);
      setPinnedEquipmentIds(returnedEquipment.map((item) => item.id));
      setSelectedEquipmentId("");
      setStatus("");
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown error";
      setStatus(`Error finding equipment: ${message}`);
      setEquipmentList([]);
      setPinnedEquipmentIds([]);
      setSelectedEquipmentId("");
    }
  };

  const clearAllPins = () => {
    setPinnedEquipmentIds([]);
  };

  const showAllPins = () => {
    setPinnedEquipmentIds(equipmentList.map((item) => item.id));
  };

  const isPinned = (equipmentId: string): boolean => {
    return pinnedEquipmentIds.includes(equipmentId);
  };

  const toggleEquipmentPin = (item: EquipmentItem) => {
    if (item.latitude === undefined || item.longitude === undefined) {
      return;
    }

    setSelectedEquipmentId(item.id);

    setPinnedEquipmentIds((currentPinned) =>
      currentPinned.includes(item.id)
        ? currentPinned.filter((id) => id !== item.id)
        : [...currentPinned, item.id]
    );

    setLatitude(item.latitude);
    setLongitude(item.longitude);
  };

  const openActionForEquipment = (item: EquipmentItem) => {
    if (item.latitude !== undefined && item.longitude !== undefined) {
      setLatitude(item.latitude);
      setLongitude(item.longitude);
    }

    setSelectedEquipmentId(item.id);
    openActionDialog(item);
  };

  const onMapPinSelect = (pinId: string) => {
    const selectedItem = equipmentList.find((item) => item.id === pinId);

    if (!selectedItem) {
      return;
    }

    setSelectedEquipmentId(pinId);

    openActionForEquipment(selectedItem);
  };

  const executeAction = (actionKey?: string) => {
    if (!selectedEquipment) {
      return;
    }

    const action = actionKey || selectedAction;

    const handled = executeActionDialogSelection(action, selectedEquipment, {
      onNewNotification,
      onOpenNotifications,
      onWorkHistory,
      onEquipmentDetails,
      onFlocDetails,
      onCogniteDocuments
    });

    if (!handled) {
      setStatus(`Action selected: ${action}`);
    }

    closeActionDialog();
  };

  const onMapPinHover = (pinId: string | null) => {
    const targetId = pinId || "";
    setHoveredEquipmentId(targetId);
    if (targetId) {
      setSelectedEquipmentId(targetId);
    }
  };

  const mapPins: AzureMapPin[] = equipmentList
    .filter(
      (item) =>
        isPinned(item.id) &&
        item.latitude !== undefined &&
        item.longitude !== undefined
    )
    .map((item) => ({
      id: item.id,
      latitude: item.latitude as number,
      longitude: item.longitude as number,
      label: item.sortField || item.equipmentNumber,
      color: "DarkRed"
    }));

  const allPinsShown =
    equipmentList.length > 0 &&
    pinnedEquipmentIds.length === equipmentList.length;
  const noPinsSelected = pinnedEquipmentIds.length === 0;

  return (
    <div className="pcf-page">
      <div className="pcf-header">
        <div className="pcf-header-content">
          <div className="pcf-header-title">Geo Location</div>
          <div className="pcf-header-subtitle">
            {flocDisplayName || "Location Not Selected"}
          </div>
        </div>

        <button
          className="pcf-header-button home"
          onClick={onBack}
          title="Home"
        >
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

      <div
        className={
          isMapExpanded
            ? "pcf-content geo-location-content geo-location-content-expanded"
            : "pcf-content geo-location-content"
        }
      >
        <div
          className={
            isMapExpanded
              ? "geo-map-container expanded"
              : "geo-map-container"
          }
        >
          <AzureMapView
            latitude={latitude}
            longitude={longitude}
            zoom={18}
            pins={mapPins}
            showPins={pinnedEquipmentIds.length > 0}
            onPinSelect={onMapPinSelect}
            onPinHover={onMapPinHover}
          />
        </div>

        <div className="geo-map-toolbar-row">
          <div className="geo-coordinate">
            {isValidCoordinate(latitude, longitude)
              ? `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`
              : "Location not available"}
          </div>

          <button
            type="button"
            className="geo-map-link-button"
            onClick={() => setIsMapExpanded(!isMapExpanded)}
          >
            {isMapExpanded ? "Collapse" : "Expand"}
          </button>
        </div>

        {equipmentList.length > 0 && (
          <div className="geo-pin-actions">
            <button
              type="button"
              className={
                allPinsShown
                  ? "geo-show-pins-button geo-show-pins-button-disabled"
                  : "geo-show-pins-button geo-show-pins-button-enabled"
              }
              onClick={showAllPins}
              disabled={allPinsShown}
            >
              Show All Pins
            </button>

            <button
              type="button"
              className={
                noPinsSelected
                  ? "geo-clear-pins-button geo-clear-pins-button-disabled"
                  : "geo-clear-pins-button geo-clear-pins-button-enabled"
              }
              onClick={clearAllPins}
              disabled={noPinsSelected}
            >
              Clear All Pins
            </button>
          </div>
        )}

        <PrimaryButton
          text="Use My Current Location"
          onClick={useCurrentLocation}
          styles={{ root: { width: "100%", marginTop: 12 } }}
        />

        <div className="geo-form-row">
          <label className="geo-form-label">Equipment Category</label>

          <Dropdown
            placeholder="Press to Select (optional)"
            options={categoryOptions}
            selectedKey={selectedCategory}
            onChange={(_, option) =>
              setSelectedCategory(String(option?.key || ""))
            }
            styles={{
              root: { flex: 1 }
            }}
          />
        </div>

        <div className="geo-form-row">
          <label className="geo-form-label">Search Radius (ft)</label>

          <ChoiceGroup
            selectedKey={selectedRadius}
            options={radiusOptions}
            onChange={(_, option) =>
              setSelectedRadius(String(option?.key || "10"))
            }
            styles={{
              root: { flex: 1 },
              flexContainer: {
                display: "flex",
                justifyContent: "flex-start",
                gap: 12,
                flexWrap: "nowrap"
              }
            }}
          />
        </div>

        <PrimaryButton
          text="Find Equipment"
          onClick={findEquipment}
          styles={{
            root: {
              width: "100%",
              marginTop: 12,
              background: "#315f32",
              borderColor: "#315f32",
              fontSize: 18,
              fontWeight: "600"
            }
          }}
        />

        <div className="geo-equipment-header">Equipment Returned</div>

        {status && <div className="tab-status-text">{status}</div>}

        <div className="equipment-result-count">
          {equipmentList.length} Results Found
        </div>

        <div className="geo-equipment-list">
          {equipmentList.map((item: EquipmentItem) => (
            <div
              key={item.id}
              ref={(element) => {
                equipmentRowRefs.current[item.id] = element;
              }}
              className={
                selectedEquipmentId === item.id
                  ? "geo-equipment-row geo-equipment-row-selected"
                  : hoveredEquipmentId === item.id
                    ? "geo-equipment-row geo-equipment-row-hovered"
                    : "geo-equipment-row"
              }
            >
              <div className="geo-equipment-row-text">
                <div className="tab-list-row-title">
                  {item.sortField || item.equipmentNumber}
                  {item.description ? ` (${item.description})` : ""}
                </div>

                <div className="tab-list-row-subtitle">
                  {item.catalogProfileCode || item.objectTypeCode}
                </div>
              </div>

              <button
                type="button"
                className={
                  isPinned(item.id)
                    ? "geo-row-pin-button geo-row-pin-button-active"
                    : "geo-row-pin-button geo-row-pin-button-inactive"
                }
                onClick={() => toggleEquipmentPin(item)}
                title={isPinned(item.id) ? "Unselect map pin" : "Select map pin"}
              >
                ⌖
              </button>
            </div>
          ))}
        </div>

        <ActionDialog
          hidden={!showActionDialog}
          selectedEquipment={selectedEquipment}
          selectedAction={selectedAction}
          onSelectedActionChange={setSelectedAction}
          onDismiss={closeActionDialog}
          onExecuteAction={executeAction}
        />
      </div>
    </div>
  );
};
