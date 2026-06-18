import "./styles/common.css";
import * as React from "react";
import { useEffect, useState } from "react";
import { EquipmentItem } from "./models/EquipmentModels";
import { EquipmentDetailsTab } from "./components/tabs/EquipmentDetailsTab";
import { FlocDetailsTab } from "./components/tabs/FlocDetailsTab";
import { OpenNotificationsTab } from "./components/tabs/OpenNotificationsTab";
import { WorkHistoryTab } from "./components/tabs/WorkHistoryTab";
import { IInputs } from "./generated/ManifestTypes";
import { MainLayout } from "./components/layout/MainLayout";
import { AccessTab } from "./components/tabs/AccessTab";
import { CreateNotification } from "./components/tabs/CreateNotification";
import { EquipmentSortTab } from "./components/tabs/EquipmentSortTab";
import { FunctionalLocationTab } from "./components/tabs/FunctionalLocationTab";
import { GeoLocationTab } from "./components/tabs/GeoLocationTab";
import { LocationTab } from "./components/tabs/LocationTab";
import { LocationChangedTab } from "./components/tabs/LocationChangedTab";
import { GoTab } from "./components/tabs/GoTab";
import { DocumentPreviewTab } from "./components/tabs/DocumentPreviewTab";
import { SelectedLocation } from "./models/LocationModels";
import { UserPrimaryFlocService } from "./services/dataverse/UserPrimaryFlocService";
import { FlocLocationService } from "./services/dataverse/FlocLocationService";

interface NavigationSnapshot {
  screen: ScreenKey;
  selectedLocation: SelectedLocation;
  selectedEquipment: EquipmentItem | null;
  documentPreviewSeedBase64: string;
  documentPreviewSourceScreen: ScreenKey;
}

export interface AppProps {
  context: ComponentFramework.Context<IInputs>;
  dataset: ComponentFramework.PropertyTypes.DataSet;
  width: number;
  height: number;
  /** Driven by PCF property EnableAnnotations. When false, Annotate and Clear Marks are hidden in viewer. */
  enableAnnotations?: boolean;
}

export type ScreenKey =
  | "loading"
  | "go"
  | "access"
  | "createNotification"
  | "equipmentSort"
  | "functionalLocation"
  | "geoLocation"
  | "location"
  | "locationChanged"
  | "documentPreview"
  | "openNotifications"
  | "workHistory"
  | "equipmentDetails"
  | "flocDetails"
  | "cogniteDocuments";

export const App = ({ context, dataset, width, height, enableAnnotations = true }: AppProps) => {
  const [activeScreen, setActiveScreen] = useState<ScreenKey>("loading");
  const [documentPreviewSeedBase64, setDocumentPreviewSeedBase64] = useState("");
  const [documentPreviewSourceScreen, setDocumentPreviewSourceScreen] =
    useState<ScreenKey>("createNotification");

  const [selectedLocation, setSelectedLocation] = useState<SelectedLocation>({
    id: "",
    name: "Set Location",
    bu: "",
    flocCode: ""
  });
  const [selectedEquipment, setSelectedEquipment] =
    useState<EquipmentItem | null>(null);
  const [navigationStack, setNavigationStack] = useState<NavigationSnapshot[]>([]);
  const navigationStackRef = React.useRef<NavigationSnapshot[]>([]);

  useEffect(() => {
    navigationStackRef.current = navigationStack;
  }, [navigationStack]);

  const buildSnapshot = React.useCallback(
    (screen: ScreenKey): NavigationSnapshot => ({
      screen,
      selectedLocation: { ...selectedLocation },
      selectedEquipment: selectedEquipment ? { ...selectedEquipment } : null,
      documentPreviewSeedBase64,
      documentPreviewSourceScreen
    }),
    [documentPreviewSeedBase64, documentPreviewSourceScreen, selectedEquipment, selectedLocation]
  );

  const restoreSnapshot = React.useCallback((snapshot: NavigationSnapshot) => {
    setSelectedLocation({ ...snapshot.selectedLocation });
    setSelectedEquipment(snapshot.selectedEquipment ? { ...snapshot.selectedEquipment } : null);
    setDocumentPreviewSeedBase64(snapshot.documentPreviewSeedBase64);
    setDocumentPreviewSourceScreen(snapshot.documentPreviewSourceScreen);
    setActiveScreen(snapshot.screen);
  }, []);

  const navigateTo = React.useCallback(
    (
      screen: ScreenKey,
      options?: {
        selectedLocation?: SelectedLocation;
        selectedEquipment?: EquipmentItem | null;
        documentPreviewSeedBase64?: string;
        documentPreviewSourceScreen?: ScreenKey;
        pushCurrent?: boolean;
        resetStack?: boolean;
      }
    ) => {
      const pushCurrent = options?.pushCurrent !== false;

      if (options?.resetStack) {
        setNavigationStack([]);
      } else if (pushCurrent && activeScreen !== "loading") {
        setNavigationStack((current) => [...current, buildSnapshot(activeScreen)]);
      }

      if (options?.selectedLocation !== undefined) {
        setSelectedLocation({ ...options.selectedLocation });
      }
      if (options?.selectedEquipment !== undefined) {
        setSelectedEquipment(options.selectedEquipment ? { ...options.selectedEquipment } : null);
      }
      if (options?.documentPreviewSeedBase64 !== undefined) {
        setDocumentPreviewSeedBase64(options.documentPreviewSeedBase64);
      }
      if (options?.documentPreviewSourceScreen !== undefined) {
        setDocumentPreviewSourceScreen(options.documentPreviewSourceScreen);
      }

      setActiveScreen(screen);
    },
    [activeScreen, buildSnapshot]
  );

  const goBack = React.useCallback((fallbackScreen: ScreenKey = "access") => {
    const stack = navigationStackRef.current;
    const previous = stack[stack.length - 1];

    if (!previous) {
      navigateTo(fallbackScreen, { pushCurrent: false });
      return;
    }

    setNavigationStack(stack.slice(0, -1));
    restoreSnapshot(previous);
  }, [navigateTo, restoreSnapshot]);

  const goHome = React.useCallback(() => {
    setNavigationStack([]);
    setDocumentPreviewSeedBase64("");
    setDocumentPreviewSourceScreen("access");
    setActiveScreen("access");
  }, []);

  useEffect(() => {
    const initializeUserLocation = async () => {
      try {
        const savedFlocCode =
          await UserPrimaryFlocService.getUserPrimaryFlocCode(context);

        if (!savedFlocCode) {
          setNavigationStack([]);
          setActiveScreen("go");
          return;
        }

        const normalizedSavedFloc = savedFlocCode.trim().toLowerCase();

        let matchedLocation = await FlocLocationService.getLocationByFlocCode(
          context,
          savedFlocCode
        );

        if (!matchedLocation) {
          const locations = await FlocLocationService.getAllLocations(context);

          matchedLocation =
            locations.find((location) => {
              const flocCode = (location.flocCode || "").trim().toLowerCase();
              const flocName = (location.flocName || "").trim().toLowerCase();
              const name = (location.name || "").trim().toLowerCase();

              return (
                flocCode === normalizedSavedFloc ||
                name === normalizedSavedFloc ||
                flocName === normalizedSavedFloc ||
                flocCode.includes(normalizedSavedFloc) ||
                normalizedSavedFloc.includes(flocCode)
              );
            }) || null;
        }

        const displayName =
          matchedLocation?.flocName ||
          matchedLocation?.name ||
          savedFlocCode;

        setSelectedLocation({
          id: matchedLocation?.id || "",
          name: displayName,
          bu: matchedLocation?.bu || "",
          flocCode: matchedLocation?.flocCode || savedFlocCode,
          buGroupId: matchedLocation?.buGroupId || "",
          geoSearchType: matchedLocation?.geoSearchType || "",
          latitude: matchedLocation?.latitude,
          longitude: matchedLocation?.longitude
        });

        setNavigationStack([]);
        setActiveScreen("access");
      } catch {
        setNavigationStack([]);
        setActiveScreen("go");
      }
    };

    initializeUserLocation();
  }, [context]);

  const getEnvironmentName = (): string => {
    const hostName = window.location.hostname;
    return hostName.split(".")[0];
  };

  const environmentName = getEnvironmentName();

  const renderScreen = () => {
    switch (activeScreen) {
      case "loading":
        return (
          <div style={{ padding: 30, textAlign: "center" }}>
            Checking user location...
          </div>
        );

      case "go":
        return <GoTab onGo={() => navigateTo("location")} />;

      case "equipmentSort":
        return (
          <EquipmentSortTab
            context={context}
            selectedLocation={selectedLocation}
            onBack={() => goBack("access")}
            onHome={goHome}
            onNewNotification={(equipment) => {
              navigateTo("createNotification", { selectedEquipment: equipment });
            }}
            onOpenNotifications={(equipment) => {
              navigateTo("openNotifications", { selectedEquipment: equipment });
            }}
            onWorkHistory={(equipment) => {
              navigateTo("workHistory", { selectedEquipment: equipment });
            }}
            onEquipmentDetails={(equipment) => {
              navigateTo("equipmentDetails", { selectedEquipment: equipment });
            }}
            onFlocDetails={(equipment) => {
              navigateTo("flocDetails", { selectedEquipment: equipment });
            }}
            onCogniteDocuments={(equipment) => {
              navigateTo("documentPreview", {
                selectedEquipment: equipment,
                documentPreviewSeedBase64: "",
                documentPreviewSourceScreen: "cogniteDocuments"
              });
            }}
          />
        );

      case "functionalLocation":
        return (
          <FunctionalLocationTab
            context={context}
            selectedLocation={selectedLocation}
            onLocationSelected={(location) => {
              navigateTo("locationChanged", {
                selectedLocation: location,
                selectedEquipment: null
              });
            }}
            onNewNotification={(equipment) => {
              navigateTo("createNotification", { selectedEquipment: equipment });
            }}
            onEquipmentDetails={(equipment) => {
              navigateTo("equipmentDetails", { selectedEquipment: equipment });
            }}
            onFlocDetails={(equipment) => {
              navigateTo("flocDetails", { selectedEquipment: equipment });
            }}
            onBack={() => goBack("access")}
            onHome={goHome}
          />
        );

      case "geoLocation":
        return (
          <GeoLocationTab
            context={context}
            dataset={dataset}
            selectedLocation={selectedLocation}
            onNewNotification={(equipment) => {
              navigateTo("createNotification", { selectedEquipment: equipment });
            }}
            onOpenNotifications={(equipment) => {
              navigateTo("openNotifications", { selectedEquipment: equipment });
            }}
            onWorkHistory={(equipment) => {
              navigateTo("workHistory", { selectedEquipment: equipment });
            }}
            onEquipmentDetails={(equipment) => {
              navigateTo("equipmentDetails", { selectedEquipment: equipment });
            }}
            onFlocDetails={(equipment) => {
              navigateTo("flocDetails", { selectedEquipment: equipment });
            }}
            onCogniteDocuments={(equipment) => {
              navigateTo("documentPreview", {
                selectedEquipment: equipment,
                documentPreviewSeedBase64: "",
                documentPreviewSourceScreen: "cogniteDocuments"
              });
            }}
            onBack={() => goBack("access")}
          />
        );

      case "createNotification":
        return (
          <CreateNotification
            context={context}
            equipment={selectedEquipment}
            selectedLocation={selectedLocation}
            onBack={() => goBack("access")}
            onHome={goHome}
            onOpenDocumentPreview={(base64) => {
              navigateTo("documentPreview", {
                documentPreviewSeedBase64: base64,
                documentPreviewSourceScreen: "createNotification"
              });
            }}
          />
        );

      case "documentPreview":
        return (
          <DocumentPreviewTab
            context={context}
            initialBase64Input={documentPreviewSeedBase64}
            functionalLocationValue={selectedEquipment?.functionalLocationName || selectedLocation.flocCode || selectedLocation.name}
            equipmentNumberValue={selectedEquipment?.equipmentNumber || selectedEquipment?.sortField || ""}
            headerSubtitle={selectedLocation.name || "Set Location"}
            viewOnly={documentPreviewSourceScreen === "cogniteDocuments"}
            showAnnotations={enableAnnotations}
            onBack={() => goBack("access")}
            onHome={goHome}
          />
        );

      case "openNotifications":
        return (
          <OpenNotificationsTab
            context={context}
            equipment={selectedEquipment}
            selectedLocation={selectedLocation}
            onBack={() => goBack("access")}
            onHome={goHome}
          />
        );

      case "workHistory":
        return (
          <WorkHistoryTab
            context={context}
            equipment={selectedEquipment}
            selectedLocation={selectedLocation}
            onBack={() => goBack("access")}
            onHome={goHome}
          />
        );

      case "equipmentDetails":
        return selectedEquipment ? (
          <EquipmentDetailsTab
            equipment={selectedEquipment}
            selectedLocation={selectedLocation}
            onBack={() => goBack("access")}
            onHome={goHome}
          />
        ) : (
          <EquipmentSortTab
            context={context}
            selectedLocation={selectedLocation}
            onBack={() => goBack("access")}
            onHome={goHome}
            onNewNotification={(equipment) => {
              navigateTo("createNotification", { selectedEquipment: equipment });
            }}
            onOpenNotifications={(equipment) => {
              navigateTo("openNotifications", { selectedEquipment: equipment });
            }}
            onWorkHistory={(equipment) => {
              navigateTo("workHistory", { selectedEquipment: equipment });
            }}
            onEquipmentDetails={(equipment) => {
              navigateTo("equipmentDetails", { selectedEquipment: equipment });
            }}
            onFlocDetails={(equipment) => {
              navigateTo("flocDetails", { selectedEquipment: equipment });
            }}
          />
        );

      case "flocDetails":
        return selectedEquipment ? (
          <FlocDetailsTab
            context={context}
            equipment={selectedEquipment}
            selectedLocation={selectedLocation}
            onBack={() => goBack("access")}
            onHome={goHome}
          />
        ) : (
          <EquipmentSortTab
            context={context}
            selectedLocation={selectedLocation}
            onBack={() => goBack("access")}
            onHome={goHome}
            onNewNotification={(equipment) => {
              navigateTo("createNotification", { selectedEquipment: equipment });
            }}
            onOpenNotifications={(equipment) => {
              navigateTo("openNotifications", { selectedEquipment: equipment });
            }}
            onWorkHistory={(equipment) => {
              navigateTo("workHistory", { selectedEquipment: equipment });
            }}
            onEquipmentDetails={(equipment) => {
              navigateTo("equipmentDetails", { selectedEquipment: equipment });
            }}
            onFlocDetails={(equipment) => {
              navigateTo("flocDetails", { selectedEquipment: equipment });
            }}
          />
        );

      case "location":
        return (
          <LocationTab
            context={context}
            selectedLocation={selectedLocation}
            onLocationConfirmed={(location) => {
              navigateTo("locationChanged", {
                selectedLocation: location,
                selectedEquipment: null
              });
            }}
            onHome={goHome}
          />
        );

      case "locationChanged":
        return (
          <LocationChangedTab
            locationName={selectedLocation.name || selectedLocation.flocCode || "Selected Location"}
            onContinue={() => navigateTo("access", { pushCurrent: false, resetStack: true })}
            onHome={goHome}
          />
        );

      default:
        return (
          <AccessTab
            environmentName={environmentName}
            selectedLocation={selectedLocation}
            onGeoLocation={() => navigateTo("geoLocation")}
            onEquipmentSort={() => navigateTo("equipmentSort")}
            onFunctionalLocation={() => navigateTo("functionalLocation")}
            onDocumentPreview={() => {
              navigateTo("documentPreview", {
                documentPreviewSourceScreen: "access",
                documentPreviewSeedBase64: ""
              });
            }}
            onChangeLocation={() => navigateTo("location")}
          />
        );
    }
  };

  return (
    <MainLayout width={width} height={height}>
      {renderScreen()}
    </MainLayout>
  );
};
