import * as React from "react";

interface Props {
  width: number;
  height: number;
  children: React.ReactNode;
}

export const MainLayout = ({ width, height, children }: Props) => {
  const isMobile = width <= 600;
  const isTablet = width > 600 && width <= 1024;

  const shellClassName = [
    "pcf-shell",
    isMobile ? "pcf-shell-mobile" : "",
    isTablet ? "pcf-shell-tablet" : ""
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div
      className="pcf-root"
      style={{
        height: height > 0 ? `${height}px` : "100%",
        minHeight: 0,
        maxHeight: "none"
      }}
    >
      <div className={shellClassName}>{children}</div>
    </div>
  );
};
