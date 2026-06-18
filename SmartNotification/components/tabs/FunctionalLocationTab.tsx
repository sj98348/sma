import * as React from "react";
import { DefaultButton, PrimaryButton, TextField } from "@fluentui/react";
import { EquipmentItem } from "../../models/EquipmentModels";
import { IInputs } from "../../generated/ManifestTypes";
import { SelectedLocation } from "../../models/LocationModels";
import { EquipmentService } from "../../services/dataverse/EquipmentService";
import {
  FlocLocationService,
  FunctionalLocationDrilldownNode
} from "../../services/dataverse/FlocLocationService";
import {
  PlannerRestrictionContext,
  PlannerRestrictionService
} from "../../services/dataverse/PlannerRestrictionService";

interface Props {
  context: ComponentFramework.Context<IInputs>;
  selectedLocation: SelectedLocation;
  onBack: () => void;
  onHome: () => void;
  onLocationSelected: (location: SelectedLocation) => void;
  onNewNotification: (equipment: EquipmentItem) => void;
  onEquipmentDetails: (equipment: EquipmentItem) => void;
  onFlocDetails: (equipment: EquipmentItem) => void;
}

export const FunctionalLocationTab = ({
  context,
  selectedLocation,
  onBack,
  onHome,
  onLocationSelected,
  onNewNotification,
  onEquipmentDetails,
  onFlocDetails
}: Props) => {
  const initialNode = React.useMemo<FunctionalLocationDrilldownNode>(
    () => ({
      id: selectedLocation.id || "",
      floc: selectedLocation.flocCode || "",
      description: selectedLocation.name || "",
      plannerGroup: "",
      plannerGroupCode: "",
      parentFloc: ""
    }),
    [selectedLocation.id, selectedLocation.flocCode, selectedLocation.name]
  );

  const [rootNode, setRootNode] = React.useState<FunctionalLocationDrilldownNode>(initialNode);
  const [restrictionContext, setRestrictionContext] = React.useState<PlannerRestrictionContext>({
    isRestricted: false,
    plannerGroup: "",
    plannerGroupCode: "",
    startAtFloc: "",
    startAtFlocName: ""
  });
  const [breadcrumb, setBreadcrumb] = React.useState<FunctionalLocationDrilldownNode[]>(
    initialNode.floc ? [initialNode] : []
  );
  const [searchText, setSearchText] = React.useState("");
  const [children, setChildren] = React.useState<FunctionalLocationDrilldownNode[]>([]);
  const [currentNode, setCurrentNode] =
    React.useState<FunctionalLocationDrilldownNode>(initialNode);
  const [status, setStatus] = React.useState("");
  const [isLoading, setIsLoading] = React.useState(false);
  const [selectedSubCategory, setSelectedSubCategory] = React.useState("");
  const [equipmentResults, setEquipmentResults] = React.useState<EquipmentItem[]>([]);
  const [equipmentStatus, setEquipmentStatus] = React.useState("");
  const [isLoadingEquipment, setIsLoadingEquipment] = React.useState(false);

  React.useEffect(() => {
    let isCancelled = false;

    const loadRestrictionContext = async () => {
      try {
        const nextRestrictionContext = await PlannerRestrictionService.getContext(
          context,
          selectedLocation
        );

        if (isCancelled) {
          return;
        }

        setRestrictionContext(nextRestrictionContext);
        setRootNode(
          nextRestrictionContext.isRestricted && nextRestrictionContext.startAtFloc
            ? {
                id: "",
                floc: nextRestrictionContext.startAtFloc,
                description:
                  nextRestrictionContext.startAtFlocName || nextRestrictionContext.startAtFloc,
                plannerGroup: nextRestrictionContext.plannerGroup,
                plannerGroupCode: nextRestrictionContext.plannerGroupCode,
                parentFloc: ""
              }
            : initialNode
        );
      } catch {
        if (isCancelled) {
          return;
        }

        setRestrictionContext({
          isRestricted: false,
          plannerGroup: "",
          plannerGroupCode: "",
          startAtFloc: "",
          startAtFlocName: ""
        });
        setRootNode(initialNode);
      }
    };

    void loadRestrictionContext();

    return () => {
      isCancelled = true;
    };
  }, [context, initialNode, selectedLocation]);

  React.useEffect(() => {
    if (!rootNode.floc) {
      setBreadcrumb([]);
      setCurrentNode(rootNode);
      setChildren([]);
      setStatus("No functional location is selected.");
      return;
    }

    setBreadcrumb([rootNode]);
    setCurrentNode(rootNode);
    setChildren([]);
    setSearchText("");
    setStatus("");
    setSelectedSubCategory("");
    setEquipmentResults([]);
    setEquipmentStatus("");
  }, [rootNode]);

  React.useEffect(() => {
    const activeNode = breadcrumb[breadcrumb.length - 1];
    if (!activeNode?.floc) {
      return;
    }

    let isCancelled = false;

    const loadDrilldown = async () => {
      try {
        setIsLoading(true);
        setStatus("");

        const result = await FlocLocationService.getFunctionalLocationDrilldown(
          context,
          activeNode.floc
        );

        if (isCancelled) {
          return;
        }

        const filteredChildren =
          restrictionContext.isRestricted && restrictionContext.plannerGroupCode
            ? result.children.filter(
                (item) => item.plannerGroupCode === restrictionContext.plannerGroupCode
              )
            : result.children;

        setCurrentNode({
          ...result.current,
          plannerGroup:
            restrictionContext.plannerGroup || result.current.plannerGroup,
          plannerGroupCode:
            restrictionContext.plannerGroupCode || result.current.plannerGroupCode
        });
        setChildren(filteredChildren);
        setEquipmentResults([]);
        setEquipmentStatus("");
        setSelectedSubCategory("");
        setStatus(
          filteredChildren.length === 0
            ? "No lower-level functional locations were found. You can use this selection."
            : ""
        );
      } catch (error) {
        if (isCancelled) {
          return;
        }

        const message = error instanceof Error ? error.message : "Unknown error";
        setChildren([]);
        setStatus(`Unable to load functional locations: ${message}`);
      } finally {
        if (!isCancelled) {
          setIsLoading(false);
        }
      }
    };

    void loadDrilldown();

    return () => {
      isCancelled = true;
    };
  }, [breadcrumb, context, restrictionContext.isRestricted, restrictionContext.plannerGroup, restrictionContext.plannerGroupCode]);

  React.useEffect(() => {
    if (!currentNode.floc || children.length > 0) {
      setEquipmentResults([]);
      setEquipmentStatus("");
      setIsLoadingEquipment(false);
      return;
    }

    let isCancelled = false;

    const loadEquipment = async () => {
      try {
        setIsLoadingEquipment(true);
        setEquipmentStatus("");

        const results = await EquipmentService.getEquipmentForFunctionalLocation(
          context,
          currentNode.id,
          currentNode.floc
        );

        if (isCancelled) {
          return;
        }

        setEquipmentResults(results);
        setEquipmentStatus(results.length === 0 ? "No equipment was found for this functional location." : "");
      } catch (error) {
        if (isCancelled) {
          return;
        }

        const message = error instanceof Error ? error.message : "Unknown error";
        setEquipmentResults([]);
        setEquipmentStatus(`Unable to load equipment: ${message}`);
      } finally {
        if (!isCancelled) {
          setIsLoadingEquipment(false);
        }
      }
    };

    void loadEquipment();

    return () => {
      isCancelled = true;
    };
  }, [children.length, context, currentNode.floc, currentNode.id]);

  const visibleChildren = React.useMemo(() => {
    const normalizedSearch = searchText.trim().toLowerCase();
    if (!normalizedSearch) {
      return children;
    }

    return children.filter((item) => {
      const haystack = `${item.floc} ${item.description} ${item.plannerGroup}`.toLowerCase();
      return haystack.includes(normalizedSearch);
    });
  }, [children, searchText]);

  const visibleDrilldownRows = React.useMemo(() => {
    const normalizedCurrent = currentNode.floc.trim().toLowerCase();
    const dedupedChildren = visibleChildren.filter(
      (item) => item.floc.trim().toLowerCase() !== normalizedCurrent
    );

    if (!currentNode.floc) {
      return dedupedChildren;
    }

    return [currentNode, ...dedupedChildren];
  }, [currentNode, visibleChildren]);

  const getEquipmentSubCategory = React.useCallback((item: EquipmentItem): string => {
    return (item.catalogProfileCode || item.objectTypeCode || "").trim();
  }, []);

  const subCategoryOptions = React.useMemo(() => {
    return Array.from(
      new Set(
        equipmentResults
          .map((item) => getEquipmentSubCategory(item))
          .filter(Boolean)
      )
    ).sort((a, b) => a.localeCompare(b));
  }, [equipmentResults, getEquipmentSubCategory]);

  const visibleEquipment = React.useMemo(() => {
    const normalizedSearch = searchText.trim().toLowerCase();

    return equipmentResults.filter((item) => {
      const category = getEquipmentSubCategory(item);
      const matchesCategory = !selectedSubCategory || category === selectedSubCategory;
      const haystack = [
        item.description,
        item.equipmentNumber,
        item.sortField,
        item.sortName,
        item.functionalLocationName,
        category
      ]
        .join(" ")
        .toLowerCase();

      return matchesCategory && (!normalizedSearch || haystack.includes(normalizedSearch));
    });
  }, [equipmentResults, getEquipmentSubCategory, searchText, selectedSubCategory]);

  const navigateToBreadcrumb = (item: FunctionalLocationDrilldownNode) => {
    setBreadcrumb((currentTrail) => {
      const nextIndex = currentTrail.findIndex((entry) => entry.floc === item.floc);
      return nextIndex >= 0 ? currentTrail.slice(0, nextIndex + 1) : currentTrail;
    });
    setSearchText("");
  };

  const openChild = (item: FunctionalLocationDrilldownNode) => {
    setBreadcrumb((currentTrail) => [...currentTrail, item]);
    setSearchText("");
    setSelectedSubCategory("");
  };

  const goToParent = () => {
    setBreadcrumb((currentTrail) =>
      currentTrail.length > 1 ? currentTrail.slice(0, currentTrail.length - 1) : currentTrail
    );
    setSearchText("");
    setSelectedSubCategory("");
  };

  const selectCurrentLocation = () => {
    if (!currentNode.floc) {
      return;
    }

    onLocationSelected({
      ...selectedLocation,
      id: currentNode.id || selectedLocation.id,
      flocCode: currentNode.floc,
      name: currentNode.description || currentNode.floc
    });
  };

  return (
    <div className="pcf-page functional-location-screen">
      <div className="pcf-header">
        <button
          className="pcf-header-button back"
          onClick={onBack}
          title="Back"
        >
          {"<"}
        </button>

        <div className="pcf-header-content">
          <div className="pcf-header-title">Functional Location</div>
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

      <div className="pcf-content functional-location-content">
        <div className="tab-center tab-small-text functional-location-instruction">
          Click below to select Functional Location for Notification
        </div>

        <TextField
          value={currentNode.description || selectedLocation.name || currentNode.floc}
          readOnly
        />

        {breadcrumb.length > 0 && (
          <div className="functional-location-breadcrumbs">
            {breadcrumb.map((item, index) => (
              <button
                key={item.floc}
                className={`functional-location-breadcrumb functional-location-breadcrumb-depth-${Math.min(index, 5)}`}
                onClick={() => navigateToBreadcrumb(item)}
                type="button"
              >
                <span className="functional-location-breadcrumb-code">{item.floc}</span>
                <span className="functional-location-breadcrumb-divider" />
                <span className="functional-location-breadcrumb-text" title={item.description || item.floc}>
                  {item.description || item.floc}
                </span>
              </button>
            ))}
          </div>
        )}

        {breadcrumb.length > 1 && (
          <PrimaryButton
            text="Back"
            onClick={goToParent}
            styles={{ root: { width: "100%", marginTop: 8 } }}
          />
        )}

        <div className="tab-center tab-section-title functional-location-drilldown-label">
          {children.length > 0 ? "Click item below to Drill-Down" : "Equipment at this Functional Location"}
        </div>

        <TextField
          placeholder={children.length > 0 ? "Highlight by Text" : "Filter equipment by text"}
          value={searchText}
          onChange={(_, value) => setSearchText(value || "")}
        />

        {(restrictionContext.plannerGroup || currentNode.plannerGroup) && (
          <div className="functional-location-planner-group">
            Planner Group: <strong>{restrictionContext.plannerGroup || currentNode.plannerGroup}</strong>
          </div>
        )}

        {isLoading && <div className="tab-status-text">Loading functional locations...</div>}
        {status && !isLoading && <div className="tab-status-text">{status}</div>}

        {children.length > 0 ? (
          <div className="functional-location-list">
            {visibleDrilldownRows.map((item, index) => (
              <button
                key={`${item.id || item.floc}-${index}`}
                className={`pcf-list-row functional-location-row ${index === 0 ? "selected" : "functional-location-row-child"}`}
                onClick={() => {
                  if (index === 0) {
                    selectCurrentLocation();
                    return;
                  }

                  openChild(item);
                }}
                type="button"
              >
                <div className="functional-location-row-code">{item.floc}</div>
                <div className="functional-location-row-body">
                  <div className="functional-location-row-title">
                    {item.description || item.floc}
                  </div>
                </div>
              </button>
            ))}
          </div>
        ) : (
          <>
            {subCategoryOptions.length > 0 && (
              <select
                className="functional-location-subcategory-select"
                value={selectedSubCategory}
                onChange={(event) => setSelectedSubCategory(event.target.value)}
                title="Select Equipment Sub-Category"
              >
                <option value="">Equipment Sub-Category</option>
                {subCategoryOptions.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            )}

            {isLoadingEquipment && (
              <div className="tab-status-text">Loading equipment...</div>
            )}

            {equipmentStatus && !isLoadingEquipment && (
              <div className="tab-status-text">{equipmentStatus}</div>
            )}

            {!isLoadingEquipment && equipmentResults.length > 0 && (
              <div className="equipment-result-count">
                {visibleEquipment.length} Equipment Found
              </div>
            )}

            <div className="functional-location-equipment-list">
              {visibleEquipment.map((item) => (
                <div key={item.id} className="functional-location-equipment-row">
                  <div className="functional-location-equipment-main">
                    <div className="functional-location-equipment-title">
                      {item.sortField || item.equipmentNumber}
                      {item.description ? ` (${item.description})` : ""}
                    </div>
                    <div className="functional-location-equipment-meta">
                      {getEquipmentSubCategory(item)}
                    </div>
                  </div>

                  <div className="functional-location-equipment-actions">
                    <DefaultButton text="New Notification" onClick={() => onNewNotification(item)} />
                    <DefaultButton text="Equipment Details" onClick={() => onEquipmentDetails(item)} />
                    <DefaultButton text="FLOC Details" onClick={() => onFlocDetails(item)} />
                  </div>
                </div>
              ))}
            </div>
          </>
        )}

      </div>
    </div>
  );
};
