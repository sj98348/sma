import * as React from "react";
import { useEffect, useState } from "react";

import { IInputs } from "../../generated/ManifestTypes";
import { EquipmentItem } from "../../models/EquipmentModels";
import { SelectedLocation } from "../../models/LocationModels";
import { FlocDetailsItem } from "../../models/FlocModels";
import { FlocDetailsService } from "../../services/dataverse/FlocDetailsService";

interface Props {
  context: ComponentFramework.Context<IInputs>;
  equipment: EquipmentItem;
  selectedLocation: SelectedLocation;
  onBack: () => void;
  onHome: () => void;
}

export const FlocDetailsTab = ({
  context,
  equipment,
  selectedLocation,
  onBack,
  onHome
}: Props) => {
  const [flocDetails, setFlocDetails] =
    useState<FlocDetailsItem | null>(null);

  const [status, setStatus] = useState("");

  useEffect(() => {
    const loadFlocDetails = async () => {
      try {
        setStatus("Loading FLOC details...");

        let details: FlocDetailsItem | null = null;

        if (equipment.functionalLocationId) {
          try {
            details = await FlocDetailsService.getFlocDetailsById(
              context,
              equipment.functionalLocationId
            );
          } catch {
            details = null;
          }
        }

        if (!details && equipment.functionalLocationName) {
          details = await FlocDetailsService.getFlocDetailsByName(
            context,
            equipment.functionalLocationName
          );
        }

        setFlocDetails(details);
        setStatus(details ? "" : "FLOC details were not found.");
      } catch (error) {
        const message = error instanceof Error ? error.message : "Unknown error";
        setStatus(`Error loading FLOC details: ${message}`);
      }
    };

    loadFlocDetails();
  }, [context, equipment]);

  const flocName =
    flocDetails?.name ||
    equipment.functionalLocationName ||
    equipment.sortField ||
    "-";

  return (
    <div className="pcf-page">
      <div className="pcf-header">
        <button
          className="pcf-header-button back"
          onClick={onBack}
          title="Back"
        >
          {"<"}
        </button>

        <div className="pcf-header-content">
          <div className="pcf-header-title">More Info</div>
          <div className="pcf-header-subtitle">
            {selectedLocation.name || "Set Location"}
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

      <div className="pcf-content floc-details-content">
        <div className="floc-title-card">
          <div>FLOC:</div>
          <div className="floc-title-value">{flocName}</div>
        </div>

        {status && <div className="tab-status-text">{status}</div>}

        <DetailRow
          label="Maintenance Plant"
          value={flocDetails?.maintenancePlant}
        />

        <DetailRow
          label="Description"
          value={flocDetails?.description}
        />

        <DetailRow
          label="Main Work Center"
          value={flocDetails?.mainWorkCenter}
        />

        <DetailRow
          label="Planner Plant"
          value={flocDetails?.plannerPlant}
        />

        <DetailRow
          label="Planner Group"
          value={flocDetails?.plannerGroup}
        />

        <DetailRow
          label="Plant Section"
          value={flocDetails?.plantSection}
        />
      </div>
    </div>
  );
};

interface DetailRowProps {
  label: string;
  value?: string;
}

const DetailRow = ({ label, value }: DetailRowProps) => {
  return (
    <div className="pcf-detail-row">
      <div className="pcf-detail-label">{label}</div>
      <div className="pcf-detail-value">{value || "-"}</div>
    </div>
  );
};
