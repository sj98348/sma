import * as React from "react";

interface Props {
  onGo: () => void;
}

export const GoTab = ({ onGo }: Props) => {
  return (
    <div className="mobile-screen">
      <div className="canvas-red-header">
        <div className="canvas-header-title">Smart Equipment Access</div>
      </div>

      <div className="go-screen-content">
        <div className="go-main-text">
          Please Select Your Current Location.
        </div>

        <div className="go-sub-text">
          You only have to do this once.
        </div>

        <button className="go-large-button" onClick={onGo}>
          Go
        </button>
      </div>
    </div>
  );
};
