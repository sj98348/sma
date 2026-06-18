import * as React from "react";
import { SelectedLocation } from "../../models/LocationModels";

interface Props {
  environmentName: string;
  selectedLocation: SelectedLocation;
  onGeoLocation: () => void;
  onEquipmentSort: () => void;
  onFunctionalLocation: () => void;
  onDocumentPreview: () => void;
  onChangeLocation: () => void;
}

const isGeoSearchDisabled = (location: SelectedLocation): boolean => {
  const geoSearchType = (location.geoSearchType || "").trim().toLowerCase();

  return geoSearchType === "no geo search" || geoSearchType.includes("no geo search");
};

export const AccessTab = ({
  environmentName,
  selectedLocation,
  onGeoLocation,
  onEquipmentSort,
  onFunctionalLocation,
  onDocumentPreview,
  onChangeLocation
}: Props) => {
  const locationName =
    selectedLocation.name &&
    selectedLocation.name !== "Set Location" &&
    selectedLocation.name !== selectedLocation.flocCode
      ? selectedLocation.name
      : selectedLocation.flocCode
        ? `FLOC ${selectedLocation.flocCode}`
        : "Location Not Selected";

  return (
  <div className="access-screen">
    <div className="access-header">
      <div className="access-title">Smart Equipment Access</div>
      <div className="access-subtitle">{locationName}</div>
    </div>

    <div className="access-content">
      <div className="access-question">
        How Would You Like to Locate Your Asset?
      </div>

      {!isGeoSearchDisabled(selectedLocation) && (
        <button className="access-tile-button" onClick={onGeoLocation}>
          <span>Geographic Location or</span>
          <span>Equipment Category</span>
        </button>
      )}

      <button className="access-tile-button" onClick={onEquipmentSort}>
        Equipment Search
      </button>

      <button className="access-tile-button" onClick={onFunctionalLocation}>
        <span>Functional Location</span>
        <span>Hierarchy</span>
      </button>

      <button className="access-tile-button" onClick={onDocumentPreview}>
        <span>PDF Preview</span>
        <span>Local File Test</span>
      </button>

      <div className="access-footer-row">

  <button
    className="access-change-location"
    onClick={onChangeLocation}
    title="Change Location"
  >
    <svg
      width="55"
      height="55"
      viewBox="0 0 24 24"
      fill="none"
      stroke="#444"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M5 18L8 12H19L16 18H5Z" />
      <path d="M12 16C14.3 13.3 15.5 11.4 15.5 9.2A3.5 3.5 0 0 0 8.5 9.2C8.5 11.4 9.7 13.3 12 16Z" />
      <circle cx="12" cy="9.4" r="1.1" fill="#444" />
    </svg>

    <span>Change Location</span>
  </button>

  <div className="access-environment">
    {environmentName}
  </div>

</div>
    </div>
  </div>
);
}
