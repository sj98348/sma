import * as React from "react";
import { PrimaryButton } from "@fluentui/react";

interface Props {
  locationName: string;
  onContinue: () => void;
  onHome: () => void;
}

export const LocationChangedTab = ({
  locationName,
  onContinue,
  onHome
}: Props) => {
  return (
    <div className="pcf-page">
      <div className="pcf-header">
        <div className="pcf-header-content">
          <div className="pcf-header-title">Location Changed</div>
          <div className="pcf-header-subtitle">{locationName}</div>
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

      <div className="pcf-content" style={{ textAlign: "center", paddingTop: 40 }}>
        <div style={{ fontSize: 24, fontWeight: 600, marginBottom: 10 }}>
          Location updated successfully
        </div>

        <div style={{ fontSize: 16, marginBottom: 28 }}>
          Continue to Smart Equipment Access.
        </div>

        <PrimaryButton
          text="Continue"
          onClick={onContinue}
          styles={{
            root: {
              width: 220,
              height: 48,
              background: "#315f32",
              borderColor: "#315f32",
              fontSize: 18,
              fontWeight: 600
            }
          }}
        />
      </div>
    </div>
  );
};
