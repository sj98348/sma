import * as React from "react";
import { useEffect, useRef, useState } from "react";
import { MapConfig } from "../../services/config/MapConfig";

export interface AzureMapPin {
  id: string;
  latitude: number;
  longitude: number;
  label?: string;
  color?: string;
}

interface Props {
  latitude: number;
  longitude: number;
  zoom?: number;
  azureMapsKey?: string;
  pins?: AzureMapPin[];
  showPins?: boolean;
  onPinSelect?: (pinId: string) => void;
  onPinHover?: (pinId: string | null) => void;
}

interface AzureMapsWindow extends Window {
  atlas?: {
    Map: new (
      container: HTMLDivElement,
      options: Record<string, unknown>
    ) => AzureMapInstance;
    HtmlMarker: new (
      options: Record<string, unknown>
    ) => AzureMarkerInstance;
  };
}

interface AzureMapInstance {
  dispose: () => void;
  setCamera: (options: Record<string, unknown>) => void;
  events: {
    add: (...args: unknown[]) => void;
  };
  markers: {
    add: (marker: AzureMarkerInstance | AzureMarkerInstance[]) => void;
    remove: (marker: AzureMarkerInstance | AzureMarkerInstance[]) => void;
  };
}

interface AzureMarkerInstance {
  setOptions: (options: Record<string, unknown>) => void;
}

const AZURE_MAPS_SCRIPT_ID = "azure-maps-script";
const AZURE_MAPS_CSS_ID = "azure-maps-css";

const getMapErrorMessage = (event?: unknown): string => {
  if (!event || typeof event !== "object") {
    return "Unable to initialize Azure Maps.";
  }

  const maybeError = event as { error?: { message?: string } };
  return maybeError.error?.message || "Unable to initialize Azure Maps.";
};

export const AzureMapView = ({
  latitude,
  longitude,
  zoom = MapConfig.defaultZoom,
  azureMapsKey = MapConfig.azureMapsKey,
  pins = [],
  showPins = false,
  onPinSelect,
  onPinHover
}: Props) => {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<AzureMapInstance | null>(null);
  const markerRef = useRef<AzureMarkerInstance | null>(null);
  const pinMarkersRef = useRef<{ marker: AzureMarkerInstance; pinId: string }[]>([]);
  const [loadError, setLoadError] = useState("");
  const [mapInitialized, setMapInitialized] = useState(false);

  const azureWindow = window as AzureMapsWindow;

  const loadAzureMaps = (): Promise<void> => {
    return new Promise((resolve, reject) => {
      if (azureWindow.atlas) {
        resolve();
        return;
      }

      if (!document.getElementById(AZURE_MAPS_CSS_ID)) {
        const link = document.createElement("link");
        link.id = AZURE_MAPS_CSS_ID;
        link.rel = "stylesheet";
        link.href = MapConfig.azureMapsCssUrl;
        document.head.appendChild(link);
      }

      const existingScript = document.getElementById(
        AZURE_MAPS_SCRIPT_ID
      ) as HTMLScriptElement | null;

      if (existingScript) {
        existingScript.addEventListener("load", () => resolve());
        existingScript.addEventListener("error", () =>
          reject(new Error("Unable to load Azure Maps script"))
        );
        return;
      }

      const script = document.createElement("script");
      script.id = AZURE_MAPS_SCRIPT_ID;
      script.src = MapConfig.azureMapsScriptUrl;
      script.async = true;
      script.defer = true;

      script.onload = () => resolve();
      script.onerror = () =>
        reject(new Error("Unable to load Azure Maps script"));

      document.body.appendChild(script);
    });
  };

  const renderMap = () => {
    if (!mapContainerRef.current || !azureWindow.atlas) {
      return;
    }

    if (!azureMapsKey) {
      setLoadError("Azure Maps key is missing in MapConfig.ts.");
      return;
    }

    const center = [longitude, latitude];

    mapRef.current = new azureWindow.atlas.Map(mapContainerRef.current, {
      center,
      zoom,
      view: "Auto",
      style: "satellite_road_labels",
      authOptions: {
        authType: "subscriptionKey",
        subscriptionKey: azureMapsKey
      }
    });

    mapRef.current.events.add("error", (event: unknown) => {
      setLoadError(`Azure Maps error: ${getMapErrorMessage(event)}`);
    });

    mapRef.current.events.add("ready", () => {
      if (!azureWindow.atlas || !mapRef.current) {
        return;
      }

      markerRef.current = new azureWindow.atlas.HtmlMarker({
        color: "DodgerBlue",
        text: "",
        position: center
      });

      mapRef.current.markers.add(markerRef.current);
      setMapInitialized(true);
    });
  };

  const updateMapPosition = () => {
    if (!mapRef.current) {
      return;
    }

    const center = [longitude, latitude];

    mapRef.current.setCamera({
      center,
      zoom
    });

    if (markerRef.current) {
      markerRef.current.setOptions({
        position: center
      });
    }
  };

  useEffect(() => {
    const loadAndRenderMap = async () => {
      try {
        await loadAzureMaps();

        if (latitude === 0 && longitude === 0) {
          return;
        }

        renderMap();
      } catch (error) {
        const message =
          error instanceof Error ? error.message : "Azure Maps failed to load";

        setLoadError(message);
      }
    };

    loadAndRenderMap();

    return () => {
      if (mapRef.current) {
        mapRef.current.dispose();
        mapRef.current = null;
        setMapInitialized(false);
      }
    };
  }, []);

  useEffect(() => {
    if (latitude === 0 && longitude === 0) {
      return;
    }

    if (mapInitialized) {
      updateMapPosition();
      return;
    }

    const tryRender = async () => {
      try {
        await loadAzureMaps();
        if (!mapRef.current) {
          renderMap();
        }
      } catch {
        // ignore, first useEffect will have set loadError
      }
    };

    tryRender();
  }, [latitude, longitude]);


  const clearPinMarkers = () => {
    if (!mapRef.current || pinMarkersRef.current.length === 0) {
      pinMarkersRef.current = [];
      return;
    }

    mapRef.current.markers.remove(pinMarkersRef.current.map((entry) => entry.marker));
    pinMarkersRef.current = [];
  };

  const syncPinMarkers = () => {
    if (!mapRef.current || !azureWindow.atlas) {
      return;
    }

    clearPinMarkers();

    if (!showPins || pins.length === 0) {
      return;
    }

    const markerEntries = pins
      .filter(
        (pin) =>
          Number.isFinite(pin.latitude) &&
          Number.isFinite(pin.longitude)
      )
      .map((pin) => {
        const marker = new azureWindow.atlas!.HtmlMarker({
            color: pin.color || "DarkRed",
            text: pin.label || "",
            position: [pin.longitude, pin.latitude]
        });

        // Support pin tap/click actions (Geo -> New Notification flow).
        mapRef.current?.events.add("click", marker, () => {
          if (onPinSelect) {
            onPinSelect(pin.id);
          }
        });

        mapRef.current?.events.add("mouseenter", marker, () => {
          if (onPinHover) {
            onPinHover(pin.id);
          }
        });

        mapRef.current?.events.add("mouseover", marker, () => {
          if (onPinHover) {
            onPinHover(pin.id);
          }
        });

        mapRef.current?.events.add("mouseleave", marker, () => {
          if (onPinHover) {
            onPinHover(null);
          }
        });

        mapRef.current?.events.add("mouseout", marker, () => {
          if (onPinHover) {
            onPinHover(null);
          }
        });

        return {
          marker,
          pinId: pin.id
        };
      });

    if (markerEntries.length > 0) {
      mapRef.current.markers.add(markerEntries.map((entry) => entry.marker));
      pinMarkersRef.current = markerEntries;
    }
  };

  useEffect(() => {
    updateMapPosition();
  }, [latitude, longitude, zoom]);

  useEffect(() => {
    syncPinMarkers();
  }, [pins, showPins, onPinSelect, onPinHover]);

  if (loadError) {
    return <div className="azure-map-error">{loadError}</div>;
  }

  return <div ref={mapContainerRef} className="azure-map-view" />;
};
