import * as React from "react";
import { EquipmentItem } from "../../models/EquipmentModels";
import { SelectedLocation } from "../../models/LocationModels";

interface Props {
  equipment: EquipmentItem;
  selectedLocation: SelectedLocation;
  onBack: () => void;
  onHome: () => void;
}

export const EquipmentDetailsTab = ({
  equipment,
  selectedLocation,
  onBack,
  onHome
}: Props) => {
  return (
    <div className="pcf-page equipment-details-screen">
      <div className="pcf-header equipment-details-header">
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

      <div className="pcf-content equipment-details-content">
        <div className="equipment-title-card">
          <div>Equipment:</div>
          <div className="equipment-title-value">
            {equipment.sortField || equipment.equipmentNumber || "-"}
          </div>
        </div>

        <DetailRow label="Maintenance Plant" value={equipment.maintenancePlant} />
        <DetailRow label="Description" value={equipment.description} />
        <DetailRow
          label="Functional Location"
          value={equipment.functionalLocationName}
        />
        <DetailRow label="Equip Sort Field" value={equipment.sortField} />
        <DetailRow label="Equipment Number" value={equipment.equipmentNumber} />
        <DetailRow
          label="Catalog Profile Code"
          value={equipment.catalogProfileCode}
        />
        <DetailRow label="Main Work Center" value={equipment.mainWorkCenter} />
        <DetailRow label="Planner Group" value={equipment.plannerGroupName} />
        <DetailRow label="ABC Indicator" value={equipment.abcIndicator} />
        <DetailRow label="Manufacturer" value={equipment.manufacturer} />
        <DetailRow label="Model" value={equipment.model} />
        <DetailRow label="Serial Number" value={equipment.serialNumber} />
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
