import * as React from "react";
import { useState } from "react";
import {
  PrimaryButton,
  Spinner,
  TextField
} from "@fluentui/react";

import { IInputs } from "../../generated/ManifestTypes";
import { EquipmentItem } from "../../models/EquipmentModels";
import { SelectedLocation } from "../../models/LocationModels";
import {
  EquipmentSearchMode,
  EquipmentService
} from "../../services/dataverse/EquipmentService";
import { EquipmentSearchConfig } from "../../services/config/DataverseConfig";
import { PlannerRestrictionService } from "../../services/dataverse/PlannerRestrictionService";
import {
  ActionDialog,
  executeActionDialogSelection,
  useActionDialogState
} from "../popup/ActionDialog";

interface Props {
  context: ComponentFramework.Context<IInputs>;
  selectedLocation: SelectedLocation;
  onBack: () => void;
  onHome: () => void;
  onNewNotification: (equipment: EquipmentItem) => void;
  onOpenNotifications: (equipment: EquipmentItem) => void;
  onWorkHistory: (equipment: EquipmentItem) => void;
  onEquipmentDetails: (equipment: EquipmentItem) => void;
  onFlocDetails: (equipment: EquipmentItem) => void;
  onCogniteDocuments?: (equipment: EquipmentItem) => void;
}

export const EquipmentSortTab = ({
  context,
  selectedLocation,
  onBack,
  onHome,
  onNewNotification,
  onOpenNotifications,
  onWorkHistory,
  onEquipmentDetails,
  onFlocDetails,
  onCogniteDocuments
}: Props) => {
  const [searchText, setSearchText] = useState("");
  const [selectedSubCategory, setSelectedSubCategory] = useState<string>("");
  const [subCategorySearchText, setSubCategorySearchText] = useState("");
  const [searchMode, setSearchMode] =
    useState<EquipmentSearchMode>("deepSearch");
  const [results, setResults] = useState<EquipmentItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [status, setStatus] = useState("");
  const [plannerGroupCode, setPlannerGroupCode] = useState("");
  const [plannerRestricted, setPlannerRestricted] = useState(false);
  const {
    selectedEquipment,
    selectedAction,
    showActionDialog,
    setSelectedAction,
    openActionDialog,
    closeActionDialog
  } = useActionDialogState();

  React.useEffect(() => {
    let cancelled = false;

    const loadRestrictionContext = async () => {
      try {
        const restrictionContext = await PlannerRestrictionService.getContext(
          context,
          selectedLocation
        );

        if (cancelled) {
          return;
        }

        setPlannerRestricted(restrictionContext.isRestricted);
        setPlannerGroupCode((restrictionContext.plannerGroupCode || "").toLowerCase());
      } catch {
        if (!cancelled) {
          setPlannerRestricted(false);
          setPlannerGroupCode("");
        }
      }
    };

    void loadRestrictionContext();

    return () => {
      cancelled = true;
    };
  }, [context, selectedLocation]);

  const searchEquipment = async () => {
    const trimmedSearch = searchText.trim();

    if (trimmedSearch.length < 3) {
      setStatus("Please enter at least 3 characters.");
      setResults([]);
      return;
    }

    try {
      setIsLoading(true);
      setStatus("Searching equipment...");

      const searchResults =
        await EquipmentService.searchEquipmentFromDataverse(
          context,
          trimmedSearch,
          searchMode,
          selectedLocation.flocCode
        );

      const filteredResults =
        plannerRestricted && plannerGroupCode
          ? searchResults.filter((item) =>
              String(item.plannerGroupId || "")
                .toLowerCase()
                .includes(plannerGroupCode)
            )
          : searchResults;

      setResults(filteredResults);
      setSelectedSubCategory("");
      setSubCategorySearchText("");
      setStatus(
        filteredResults.length === 0 ? "No matching equipment found." : ""
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown error";
      setResults([]);
      setStatus(`Error loading equipment: ${message}`);
    } finally {
      setIsLoading(false);
    }
  };

  const clearSearch = () => {
    setSearchText("");
    setSelectedSubCategory("");
    setSubCategorySearchText("");
    setResults([]);
    setStatus("");
  };

  const getEquipmentSubCategory = (item: EquipmentItem): string => {
    return (
      item.catalogProfileCode ||
      item.objectTypeCode ||
      ""
    ).trim();
  };


  const subCategoryOptions = React.useMemo(() => {
    const distinctSubCategories = Array.from(
      new Set(
        results
          .map((item) => getEquipmentSubCategory(item))
          .filter((value): value is string => Boolean(value))
      )
    ).sort((a, b) => a.localeCompare(b));

    return distinctSubCategories.map((value) => ({
      key: value,
      text: value
    }));
  }, [results]);

  const visibleResults = results.filter((item) => {
    const textFilter = subCategorySearchText.trim().toLowerCase();
    const catalogProfile = getEquipmentSubCategory(item);

    const matchesSubCategoryDropdown =
      !selectedSubCategory || catalogProfile === selectedSubCategory;

    const searchableText = [
      item.description,
      item.equipmentNumber,
      item.sortField,
      item.sortName,
      item.functionalLocationName,
      catalogProfile
    ]
      .join(" ")
      .toLowerCase();

    const matchesTextFilter =
      !textFilter || searchableText.includes(textFilter);

    return matchesSubCategoryDropdown && matchesTextFilter;
  });

  const executeAction = (actionKey?: string) => {
    if (!selectedEquipment) {
      return;
    }

    const action = actionKey || selectedAction;

    const handled = executeActionDialogSelection(action, selectedEquipment, {
      onNewNotification,
      onOpenNotifications,
      onWorkHistory,
      onEquipmentDetails,
      onFlocDetails,
      onCogniteDocuments
    });

    if (!handled) {
      setStatus(`Action selected: ${action}`);
    }

    closeActionDialog();
  };

  const isSearchDisabled = searchText.trim().length < 3 || isLoading;

  return (
    <div className="pcf-page equipment-search-screen">
      <div className="pcf-header equipment-search-header">
        <div className="pcf-header-content">
          <div className="pcf-header-title">Equipment Search</div>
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

      <div className="pcf-content equipment-search-content">
        <div className="equipment-search-title">
          Enter Search Criteria
        </div>

        <div className="equipment-search-helper">
          3 Character Minimum
        </div>

        <div className="equipment-search-mode-row">
          <label className="equipment-radio-label">
            <input
              type="radio"
              name="equipmentSearchMode"
              value="sortStartsWith"
              checked={searchMode === "sortStartsWith"}
              onChange={() => setSearchMode("sortStartsWith")}
            />
            <span>Sort Field Starts With</span>
          </label>

          <label className="equipment-radio-label">
            <input
              type="radio"
              name="equipmentSearchMode"
              value="deepSearch"
              checked={searchMode === "deepSearch"}
              onChange={() => setSearchMode("deepSearch")}
            />
            <span>Deep Search</span>
          </label>
        </div>

        <div className="equipment-search-input-row">
          <TextField
            value={searchText}
            placeholder=""
            borderless
            onChange={(_, value) => setSearchText(value || "")}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !isSearchDisabled) {
                searchEquipment();
              }
            }}
            styles={{
              root: { flex: 1 },
              fieldGroup: { border: "1px solid #c8c8c8", borderRadius: 4, height: 54 },
              field: {
                textAlign: "center",
                fontSize: 24
              }
            }}
          />

          {searchText && (
            <button
              className="equipment-clear-button"
              onClick={clearSearch}
              title="Clear"
            >
              ×
            </button>
          )}
        </div>

        <PrimaryButton
          text="Search"
          disabled={isSearchDisabled}
          onClick={searchEquipment}
          styles={{
            root: {
              width: "100%",
              height: 54,
              marginTop: 14,
              background: "#315f32",
              borderColor: "#315f32",
              fontSize: 22,
              fontWeight: "600"
            },
            rootDisabled: {
              background: "#eeeeee",
              borderColor: "#eeeeee",
              color: "#c8c8c8"
            }
          }}
        />

        {isLoading && (
          <div className="tab-status-text">
            <Spinner label="Loading equipment..." />
          </div>
        )}

        {status && <div className="tab-status-text">{status}</div>}

        {results.length >= EquipmentSearchConfig.sortStartsWithMaxResults && (
          <div className="equipment-search-note">
            First {results.length} records shown. Enter a more specific value to narrow results.
          </div>
        )}

        <div className="equipment-result-count">
          {visibleResults.length} Results Found
        </div>

        {results.length > 0 && (
          <div className="equipment-filter-row">
            <select
              className="equipment-subcategory-select"
              value={selectedSubCategory}
              onChange={(event) => setSelectedSubCategory(event.target.value)}
              title="Select Equipment Sub-Category"
            >
              <option value="">Equipment Sub-Category</option>
              {subCategoryOptions.map((option) => (
                <option key={String(option.key)} value={String(option.key)}>
                  {option.text}
                </option>
              ))}
            </select>

            <input
              className="equipment-subcategory-search"
              placeholder="Filter by Text"
              value={subCategorySearchText}
              onChange={(event) => setSubCategorySearchText(event.target.value)}
            />
          </div>
        )}

        <div className="equipment-list">
          {visibleResults.map((item) => (
            <button
              key={item.id}
              type="button"
              className="equipment-row"
              onClick={() => openActionDialog(item)}
            >
              <div className="tab-list-row-title">
                {item.sortField || item.equipmentNumber}
                {item.description ? ` (${item.description})` : ""}
              </div>
              <div className="tab-list-row-subtitle">
                {getEquipmentSubCategory(item)}
              </div>
            </button>
          ))}
        </div>
      </div>

      <ActionDialog
        hidden={!showActionDialog}
        selectedEquipment={selectedEquipment}
        selectedAction={selectedAction}
        onSelectedActionChange={setSelectedAction}
        onDismiss={closeActionDialog}
        onExecuteAction={executeAction}
      />
    </div>
  );
};
