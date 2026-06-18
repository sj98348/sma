import * as React from "react";
import { useEffect, useMemo, useState } from "react";
import { DefaultButton, PrimaryButton, TextField } from "@fluentui/react";

import { IInputs } from "../../generated/ManifestTypes";
import { LocationOption, SelectedLocation } from "../../models/LocationModels";
import { FlocLocationService } from "../../services/dataverse/FlocLocationService";
import { UserPrimaryFlocService } from "../../services/dataverse/UserPrimaryFlocService";

interface Props {
  context: ComponentFramework.Context<IInputs>;
  selectedLocation: SelectedLocation;
  onLocationConfirmed: (location: SelectedLocation) => void;
  onHome: () => void;
}

export const LocationTab = ({
  context,
  selectedLocation,
  onLocationConfirmed,
  onHome
}: Props) => {
  const [allLocations, setAllLocations] = useState<LocationOption[]>([]);
  const [filteredLocations, setFilteredLocations] = useState<LocationOption[]>([]);
  const [selectedBU, setSelectedBU] = useState("");
  const [selectedLocationId, setSelectedLocationId] = useState("");
  const [filterText, setFilterText] = useState("");
  const [status, setStatus] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [userName, setUserName] = useState("");
  const [nearMeLocationIds, setNearMeLocationIds] = useState<Set<string> | null>(null);

  const buOptions = useMemo(
    () => FlocLocationService.getDistinctBUs(allLocations),
    [allLocations]
  );

  useEffect(() => {
    const loadLocations = async () => {
      try {
        setStatus("Loading locations...");
        setUserName(context.userSettings.userName || "Current User");

        const locations = await FlocLocationService.getAllLocations(context);
        const sortedLocations = sortLocations(locations);

        setAllLocations(sortedLocations);

        if (selectedLocation.bu) {
          setSelectedBU(selectedLocation.bu);
          filterLocations(sortedLocations, selectedLocation.bu, "", null);
        }

        setStatus("");
      } catch (error) {
        const message = error instanceof Error ? error.message : "Unknown error";
        setStatus(`Error loading locations: ${message}`);
      }
    };

    loadLocations();
  }, [context]);

  const sortLocations = (locations: LocationOption[]) => {
    return [...locations].sort((a, b) =>
      (a.flocName || a.name || a.flocCode || "").localeCompare(
        b.flocName || b.name || b.flocCode || ""
      )
    );
  };

  const filterLocations = (
    locations: LocationOption[],
    bu: string,
    text: string,
    nearMeIds: Set<string> | null = nearMeLocationIds
  ) => {
    const buFiltered = bu
      ? FlocLocationService.filterByBU(locations, bu)
      : locations;

    const textFiltered = FlocLocationService.filterByText(buFiltered, text);

    const nearMeFiltered = nearMeIds
      ? textFiltered.filter((location) => nearMeIds.has(location.id))
      : textFiltered;

    setFilteredLocations(sortLocations(nearMeFiltered));
  };

  const selectBU = (bu: string) => {
    setSelectedBU(bu);
    setSelectedLocationId("");
    filterLocations(allLocations, bu, filterText, nearMeLocationIds);
  };

  const onFilterChange = (value?: string) => {
    const text = value || "";
    setFilterText(text);
    filterLocations(allLocations, selectedBU, text, nearMeLocationIds);
  };

  const showLocationsNearMe = async () => {
    try {
      setStatus("Getting current location...");

      const position = await UserPrimaryFlocService.getCurrentPosition();

      const nearby = FlocLocationService.filterNearMe(
        allLocations,
        position.latitude,
        position.longitude,
        50
      );

      const nearbyIds = new Set(nearby.map((location) => location.id));

      setNearMeLocationIds(nearbyIds);
      setSelectedLocationId("");
      filterLocations(allLocations, selectedBU, filterText, nearbyIds);
      setStatus("");
    } catch {
      setStatus("Location service/GPS is not available.");
    }
  };

  const clearNearMeFilter = () => {
    setNearMeLocationIds(null);
    setSelectedLocationId("");
    filterLocations(allLocations, selectedBU, filterText, null);
  };

  const selected = allLocations.find(
    (location) => location.id === selectedLocationId
  );


  const getDisplayLocationName = (
    location?: SelectedLocation | LocationOption | null
  ): string => {
    if (!location) {
      return "";
    }

    return (
      ("flocName" in location ? location.flocName : "") ||
      location.name ||
      location.flocCode ||
      ""
    );
  };

  const currentLocationName =
    getDisplayLocationName(selectedLocation) || "Set Location";


  const confirmLocation = async () => {
    if (!selected) {
      setStatus("Please select a location.");
      return;
    }

    try {
      setIsSaving(true);
      setStatus("Saving selected location...");

      const user = await UserPrimaryFlocService.getLoggedInUser(context);

      await UserPrimaryFlocService.updateUserPrimaryFlocCode(
        context,
        user.email,
        user.entraObjectId,
        selected.flocCode
      );

      onLocationConfirmed({
        id: selected.id,
        name: selected.flocName || selected.name || selected.flocCode,
        bu: selected.bu,
        flocCode: selected.flocCode,
        buGroupId: selected.buGroupId,
        geoSearchType: selected.geoSearchType || "",
        latitude: selected.latitude,
        longitude: selected.longitude
      });

      setStatus("Location saved successfully.");
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown error";
      setStatus(`Error saving location: ${message}`);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="pcf-page">
      <div className="pcf-header">
        <div className="pcf-header-content">
          <div className="pcf-header-title">Locations</div>
          <div className="pcf-header-subtitle">
            {currentLocationName}
          </div>
        </div>

        <button
          className="pcf-header-button home"
          onClick={onHome}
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

      <div className="pcf-content location-body">
        <div className="location-user-block">
          <div className="location-avatar">👤</div>

          <div style={{ textAlign: "left" }}>
            <div style={{ fontWeight: 600 }}>{userName || "Current User"}</div>
            <div style={{ fontSize: 12 }}>
              {currentLocationName || "No location selected"}
            </div>
          </div>
        </div>

        <PrimaryButton
          text="Show Locations Near Me"
          onClick={showLocationsNearMe}
          styles={{ root: { width: 240, marginTop: 8 } }}
        />

        {nearMeLocationIds && (
          <DefaultButton
            text="Clear Near Me"
            onClick={clearNearMeFilter}
            styles={{ root: { width: 240, marginTop: 8 } }}
          />
        )}

        <h3 className="location-heading">Select a different location.</h3>

        <TextField
          placeholder="Filter by Text"
          value={filterText}
          onChange={(_, value) => onFilterChange(value)}
        />

        <div className="location-main-area">
          <div className="location-bu-panel">
            {buOptions.map((bu) => (
              <DefaultButton
                key={bu}
                text={bu}
                onClick={() => selectBU(bu)}
                styles={{
                  root: {
                    width: "100%",
                    marginBottom: 8,
                    background: selectedBU === bu ? "#dbeafe" : "#ffffff"
                  }
                }}
              />
            ))}
          </div>

          <div className="location-list-panel">
            {!selectedBU && filteredLocations.length === 0 && (
              <div className="location-empty-text">
                Select a business unit to view locations
              </div>
            )}

            {filteredLocations.map((location) => (
              <div
                key={location.id}
                onClick={() => setSelectedLocationId(location.id)}
                className={
                  selectedLocationId === location.id
                    ? "location-card location-card-selected"
                    : "location-card"
                }
              >
                {getDisplayLocationName(location)}
              </div>
            ))}
          </div>
        </div>

        <div className="location-confirm-section">
          <PrimaryButton
            text={isSaving ? "Saving..." : "Confirm"}
            disabled={!selectedLocationId || isSaving}
            onClick={confirmLocation}
            styles={{
              root: {
                width: 180,
                background: selectedLocationId ? "#315f32" : "#d0d0d0",
                borderColor: selectedLocationId ? "#315f32" : "#d0d0d0",
                color: "#ffffff"
              },
              rootDisabled: {
                background: "#d0d0d0",
                borderColor: "#d0d0d0",
                color: "#ffffff"
              }
            }}
          />
        </div>

        {selected && (
          <div className="location-selected-text">
            Set Location to {getDisplayLocationName(selected)}?
          </div>
        )}

        {status && <div className="pcf-status">{status}</div>}
      </div>
    </div>
  );
};
