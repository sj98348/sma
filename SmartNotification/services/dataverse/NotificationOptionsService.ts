import { IInputs } from "../../generated/ManifestTypes";
import { SelectedLocation } from "../../models/LocationModels";
import {
  NotificationOptionFields,
  NotificationOptionTables
} from "../config/DataverseConfig";
import { DataverseRepository } from "./DataverseRepository";

export interface NotificationSelectOption {
  value: string;
  label: string;
}

export interface NotificationFormOptions {
  notificationTypeOptions: NotificationSelectOption[];
  equipmentPrepOptions: NotificationSelectOption[];
  maintenanceActivityTypeOptions: NotificationSelectOption[];
  safetyOptions: NotificationSelectOption[];
  environmentOptions: NotificationSelectOption[];
  equipmentCategoryOptions: NotificationSelectOption[];
  cardModes: Record<string, "default" | "hide" | "required">;
}

interface RiskRow {
  id: string;
  description: string;
  /** Normalized text label of ngmm_riskelement (may be empty if FormattedValue is absent). */
  element: string;
  /** Raw numeric/string value of ngmm_riskelement field (used for fallback label lookup). */
  elementRaw: string;
  buGroupId: string;
}

export class NotificationOptionsService {
  private static readonly INCIDENT_OBJECT_TYPE_NAME = "incident";
  private static readonly ENGLISH_LANGUAGE_CODE = 1033;
  private static readonly EXCLUDED_EQUIPMENT_PREP_LABELS = new Set([
    "none",
    "n/a",
    "na",
    "not applicable"
  ]);
  private static readonly EXCLUDED_NOTIFICATION_TYPE_LABELS = new Set(["pm"]);
  private static readonly CARD_MODE_DEFAULT = "default" as const;
  private static readonly CARD_MODE_HIDE = "hide" as const;
  private static readonly CARD_MODE_REQUIRED = "required" as const;
  private static readonly CARD_LABELS = [
    "Equipment Prep",
    "TAR Required",
    "Long Term Shutdown Required",
    "Regulatory",
    "Maintenance Activity Type",
    "Safety Related",
    "Environment Related",
    "Equipment Category"
  ];
  private static readonly RISK_OPTION_KEYS = {
    safetyOptions: "safety",
    environmentOptions: "environment",
    equipmentCategoryOptions: "equipment"
  } as const;

  public static async getFormOptions(
    context: ComponentFramework.Context<IInputs>,
    selectedLocation: SelectedLocation
  ): Promise<NotificationFormOptions> {
    const [
      notificationTypeOptions,
      equipmentPrepOptions,
      maintenanceActivityTypeOptions,
      riskRows,
      cardModes
    ] =
      await Promise.all([
        this.getIncidentChoiceOptions(
          context,
          "ngmm_notificationtypecode",
          this.EXCLUDED_NOTIFICATION_TYPE_LABELS,
          true
        ),
        this.getIncidentChoiceOptions(
          context,
          "ngmm_requirement",
          this.getEquipmentPrepExclusionsByBusinessUnit(selectedLocation.bu),
          true
        ),
        this.getMaintenanceActivityTypeOptions(context, selectedLocation.bu),
        this.getRiskRows(context, selectedLocation.bu, true),
        this.getBusinessUnitCardModes(context, selectedLocation.bu)
      ]);

    let riskOptions = await this.buildRiskOptionsByElement(context, riskRows);

    // Safety/Environment can be empty for some BUs even when equipment rows exist.
    // In that case, retry risk options without BU filter and fill only missing categories.
    const needsRiskFallback =
      (riskOptions.safetyOptions.length === 0 || riskOptions.environmentOptions.length === 0) &&
      Boolean((selectedLocation.bu || "").trim());

    if (needsRiskFallback) {
      const allRiskRows = await this.getRiskRows(context, selectedLocation.bu, false);
      const fallbackRiskOptions = await this.buildRiskOptionsByElement(context, allRiskRows);

      riskOptions = {
        safetyOptions:
          riskOptions.safetyOptions.length > 0
            ? riskOptions.safetyOptions
            : fallbackRiskOptions.safetyOptions,
        environmentOptions:
          riskOptions.environmentOptions.length > 0
            ? riskOptions.environmentOptions
            : fallbackRiskOptions.environmentOptions,
        equipmentCategoryOptions:
          riskOptions.equipmentCategoryOptions.length > 0
            ? riskOptions.equipmentCategoryOptions
            : fallbackRiskOptions.equipmentCategoryOptions
      };
    }

    return {
      notificationTypeOptions,
      equipmentPrepOptions,
      maintenanceActivityTypeOptions,
      ...riskOptions,
      cardModes
    };
  }

  private static async buildRiskOptionsByElement(
    context: ComponentFramework.Context<IInputs>,
    rows: RiskRow[]
  ): Promise<Pick<NotificationFormOptions, "safetyOptions" | "environmentOptions" | "equipmentCategoryOptions">> {
    // Build a label map from stringmap for ngmm_riskelement to resolve raw numeric values
    // that were not returned as FormattedValue by the WebAPI.
    const elementLabelMap = await this.getRiskElementLabelMap(context);

    const resolved = rows.map((row) => ({
      ...row,
      element: row.element || elementLabelMap.get(row.elementRaw) || ""
    }));

    return {
      safetyOptions: this.toRiskOptions(resolved, this.RISK_OPTION_KEYS.safetyOptions),
      environmentOptions: this.toRiskOptions(resolved, this.RISK_OPTION_KEYS.environmentOptions),
      equipmentCategoryOptions: this.toRiskOptions(resolved, this.RISK_OPTION_KEYS.equipmentCategoryOptions)
    };
  }

  private static async getRiskElementLabelMap(
    context: ComponentFramework.Context<IInputs>
  ): Promise<Map<string, string>> {
    const fields = NotificationOptionFields.stringMap;
    const query =
      `?$select=${fields.attributeValue},${fields.label}` +
      `&$filter=${fields.objectTypeCode} eq 'ngmm_riskdescription'` +
      ` and ${fields.attributeName} eq 'ngmm_riskelement'` +
      ` and ${fields.languageCode} eq ${this.ENGLISH_LANGUAGE_CODE}` +
      "&$top=100";

    try {
      const result = await DataverseRepository.retrieveMultiple(
        context,
        NotificationOptionTables.stringMap,
        query
      );

      const map = new Map<string, string>();
      for (const row of result.entities) {
        const code = String(row[fields.attributeValue] || "").trim();
        const label = String(row[fields.label] || "").trim();
        if (code && label) {
          map.set(code, label);
        }
      }

      return map;
    } catch {
      return new Map();
    }
  }

  private static getEquipmentPrepExclusionsByBusinessUnit(businessUnit: string): Set<string> {
    const excluded = new Set<string>(this.EXCLUDED_EQUIPMENT_PREP_LABELS);

    const defaultExclusions = [
      "Third-Party Services",
      "Marine Chemist Certification",
      "Crane",
      "HVAC / Plumbing",
      "Manlift"
    ];

    const acronym = this.getBusinessUnitAcronym(businessUnit);
    let dynamicExclusions = defaultExclusions;

    if (acronym === "PL") {
      dynamicExclusions = [
        "Scaffolding",
        "Third-Party Services",
        "Insulators",
        "Manlift",
        "Marine Chemist Certification"
      ];
    } else if (acronym === "GP") {
      dynamicExclusions = ["Marine Chemist Certification"];
    } else if (acronym === "TM") {
      dynamicExclusions = [
        "Scaffolding",
        "Third-Party Services",
        "Crane",
        "Insulators",
        "Marine Chemist Certification",
        "HVAC / Plumbing"
      ];
    } else if (acronym === "MA") {
      dynamicExclusions = [
        "Third-Party Services",
        "Insulators",
        "Crane",
        "HVAC / Plumbing",
        "Manlift"
      ];
    }

    for (const label of dynamicExclusions) {
      excluded.add(label.toLowerCase());
    }

    return excluded;
  }

  private static async getIncidentChoiceOptions(
    context: ComponentFramework.Context<IInputs>,
    attributeName: string,
    excludedLabels: Set<string>,
    valueIsAttributeValue: boolean
  ): Promise<NotificationSelectOption[]> {
    const fields = NotificationOptionFields.stringMap;
    const query =
      `?$select=${fields.attributeValue},${fields.label}` +
      `&$filter=${fields.objectTypeCode} eq '${this.INCIDENT_OBJECT_TYPE_NAME}'` +
      ` and ${fields.attributeName} eq '${this.escapeODataText(attributeName)}'` +
      ` and ${fields.languageCode} eq ${this.ENGLISH_LANGUAGE_CODE}` +
      `&$orderby=${fields.attributeValue} asc` +
      "&$top=500";

    try {
      const result = await DataverseRepository.retrieveMultiple(
        context,
        NotificationOptionTables.stringMap,
        query
      );

      const byValue = new Map<string, NotificationSelectOption>();

      for (const row of result.entities) {
        const label = String(row[fields.label] || "").trim();
        const attributeValueRaw = String(row[fields.attributeValue] || "").trim();

        if (!label || !attributeValueRaw || excludedLabels.has(label.toLowerCase())) {
          continue;
        }

        const value = valueIsAttributeValue ? attributeValueRaw : label;
        if (!byValue.has(value)) {
          byValue.set(value, { value, label });
        }
      }

      return Array.from(byValue.values());
    } catch {
      return [];
    }
  }

  private static async getMaintenanceActivityTypeOptions(
    context: ComponentFramework.Context<IInputs>,
    businessUnit: string
  ): Promise<NotificationSelectOption[]> {
    const fields = NotificationOptionFields.maintenanceActivityType;
    const filters = ["statecode eq 0", `${fields.description} ne null`];

    const bu = this.normalizeBusinessUnit((businessUnit || "").trim());

    const query =
      `?$select=${fields.id},${fields.activityType},${fields.name},${fields.description},${fields.businessUnitCodes}` +
      `&$filter=${filters.join(" and ")}` +
      `&$orderby=${fields.name} asc` +
      "&$top=500";

    try {
      const result = await DataverseRepository.retrieveMultiple(
        context,
        NotificationOptionTables.maintenanceActivityType,
        query
      );

      return result.entities
        .map((row) => {
          const id = this.normalizeGuid(String(row[fields.id] || ""));
          const name = String(row[fields.name] || "").trim();
          const activityType = String(row[fields.activityType] || "").trim();
          const description = String(row[fields.description] || "").trim();
          const buCodesDisplay = String(
            row[`${fields.businessUnitCodes}@OData.Community.Display.V1.FormattedValue`] ||
              row[fields.businessUnitCodes] ||
              ""
          ).trim();

          if (!id || (!name && !activityType)) {
            return null;
          }

          if (bu && !buCodesDisplay.toLowerCase().includes(bu.toLowerCase())) {
            return null;
          }

          const baseLabel = name || activityType;
          const label = description ? `${baseLabel} - ${description}` : baseLabel;
          return { value: id, label };
        })
        .filter((option): option is NotificationSelectOption => Boolean(option));
    } catch {
      return [];
    }
  }

  private static async getRiskRows(
    context: ComponentFramework.Context<IInputs>,
    businessUnit: string,
    applyBusinessUnitFilter = true
  ): Promise<RiskRow[]> {
    const fields = NotificationOptionFields.riskDescription;
    const normalizedBusinessUnit = this.normalizeBusinessUnitForRisk((businessUnit || "").trim());

    const buildRiskQuery = (includeBusinessUnitFilter: boolean): string => {
      const filters = ["statecode eq 0"];

      if (includeBusinessUnitFilter && normalizedBusinessUnit && applyBusinessUnitFilter) {
        filters.push(
          `(${fields.businessUnit} eq '${this.escapeODataText(normalizedBusinessUnit)}' or ${fields.businessUnit} eq 'All')`
        );
      }

      return (
        `?$select=${fields.id},${fields.description},${fields.riskElement},${fields.businessUnitGroupLookup}` +
        `&$filter=${filters.join(" and ")}` +
        `&$orderby=${fields.priority} desc` +
        "&$top=500"
      );
    };

    const mapRiskRows = (entities: ComponentFramework.WebApi.Entity[]): RiskRow[] => {
      return entities
        .map((row) => {
          const id = this.normalizeGuid(String(row[fields.id] || ""));
          const description = String(row[fields.description] || "").trim();

          // FormattedValue is present for choice fields; for text fields the raw value is the label.
          // elementRaw stores the raw value as a secondary fallback for stringmap lookup.
          const formattedElement = String(
            row[`${fields.riskElement}@OData.Community.Display.V1.FormattedValue`] || ""
          ).trim();
          const elementRaw = String(row[fields.riskElement] || "").trim();
          const element = formattedElement || elementRaw;
          const buGroupId = this.normalizeGuid(String(row[fields.businessUnitGroupLookup] || ""));

          // Only discard rows that have neither id nor description.
          if (!id || !description) {
            return null;
          }

          return { id, description, element, elementRaw, buGroupId };
        })
        .filter((row): row is RiskRow => Boolean(row));
    };

    try {
      const result = await DataverseRepository.retrieveMultiple(
        context,
        NotificationOptionTables.riskDescription,
        buildRiskQuery(applyBusinessUnitFilter)
      );
      const filteredRows = mapRiskRows(result.entities);
      if (filteredRows.length > 0 || !normalizedBusinessUnit || !applyBusinessUnitFilter) {
        return filteredRows;
      }

      // Fallback: if BU-filtered query yields nothing, load all active rows.
      const fallbackResult = await DataverseRepository.retrieveMultiple(
        context,
        NotificationOptionTables.riskDescription,
        buildRiskQuery(false)
      );

      return mapRiskRows(fallbackResult.entities);
    } catch {
      return [];
    }
  }

  private static async getBusinessUnitCardModes(
    context: ComponentFramework.Context<IInputs>,
    businessUnit: string
  ): Promise<Record<string, "default" | "hide" | "required">> {
    const fields = NotificationOptionFields.businessUnitException;
    const modes: Record<string, "default" | "hide" | "required"> = {};

    for (const card of this.CARD_LABELS) {
      modes[card] = this.CARD_MODE_DEFAULT;
    }

    const normalizedBusinessUnit = this.normalizeBusinessUnitForExceptions(businessUnit);
    const query =
      `?$select=${fields.businessUnit},${fields.behavior},${fields.fieldName}` +
      `&$filter=${fields.stateCode} eq 0` +
      "&$top=500";

    try {
      const result = await DataverseRepository.retrieveMultiple(
        context,
        NotificationOptionTables.businessUnitException,
        query
      );

      for (const row of result.entities) {
        const bu = String(
          row[`${fields.businessUnit}@OData.Community.Display.V1.FormattedValue`] ||
            row[fields.businessUnit] ||
            ""
        ).trim();
        const behavior = String(
          row[`${fields.behavior}@OData.Community.Display.V1.FormattedValue`] ||
            row[fields.behavior] ||
            ""
        ).trim();
        const fieldName = String(
          row[`${fields.fieldName}@OData.Community.Display.V1.FormattedValue`] ||
            row[fields.fieldName] ||
            ""
        ).trim();

        if (!fieldName || !behavior || !bu) {
          continue;
        }

        if (bu !== normalizedBusinessUnit && bu !== "All Business Units") {
          continue;
        }

        const behaviorLower = behavior.toLowerCase();
        if (behaviorLower === "hide") {
          modes[fieldName] = this.CARD_MODE_HIDE;
        } else if (behaviorLower === "required") {
          modes[fieldName] = this.CARD_MODE_REQUIRED;
        }
      }

      return modes;
    } catch {
      return modes;
    }
  }

  private static toRiskOptions(rows: RiskRow[], elementKeyword: string): NotificationSelectOption[] {
    const keyword = this.normalizeLookupText(elementKeyword);

    return rows
      .filter((row) => this.matchesRiskElement(row.element, keyword))
      .map((row) => ({ value: row.id, label: row.description }));
  }

  private static matchesRiskElement(element: string, keyword: string): boolean {
    const normalizedElement = this.normalizeLookupText(element);
    if (!normalizedElement) {
      return false;
    }

    if (normalizedElement.includes(keyword)) {
      return true;
    }

    if (keyword === "safety") {
      return (
        normalizedElement.includes("process safety") ||
        normalizedElement.includes("safety/process") ||
        normalizedElement.includes("safety and process") ||
        normalizedElement === "safety"
      );
    }

    if (keyword === "environment") {
      return (
        normalizedElement.includes("environmental") ||
        normalizedElement === "environment"
      );
    }

    if (keyword === "equipment") {
      return (
        normalizedElement.includes("equipment category") ||
        normalizedElement === "equipment"
      );
    }

    return false;
  }

  private static normalizeLookupText(value: string): string {
    return (value || "")
      .toLowerCase()
      .replace(/\s+/g, " ")
      .trim();
  }

  private static normalizeGuid(id: string): string {
    return (id || "").replace(/[{}]/g, "").trim();
  }

  private static normalizeBusinessUnit(value: string): string {
    if (!value) {
      return "";
    }

    if (value.toLowerCase() === "g&p") {
      return "NG & NGL";
    }

    return value;
  }

  private static normalizeBusinessUnitForRisk(value: string): string {
    if (!value) {
      return "";
    }

    const normalized = value.toLowerCase();
    if (normalized === "g&p") {
      return "NG&NGLS";
    }

    if (normalized === "terminal") {
      return "Terminals";
    }

    return value;
  }

  private static normalizeBusinessUnitForExceptions(value: string): string {
    if (!value) {
      return "";
    }

    const normalized = value.toLowerCase();
    if (normalized === "terminal") {
      return "Terminals";
    }

    if (normalized === "g and p") {
      return "G&P";
    }

    return value;
  }

  private static getBusinessUnitAcronym(value: string): string {
    const normalized = (value || "").trim().toLowerCase();

    if (normalized === "pipeline") {
      return "PL";
    }

    if (normalized === "g&p" || normalized === "g and p" || normalized === "ng & ngl") {
      return "GP";
    }

    if (normalized === "terminal" || normalized === "terminals") {
      return "TM";
    }

    if (normalized === "marine") {
      return "MA";
    }

    return "RF";
  }

  private static escapeODataText(value: string): string {
    return value.replace(/'/g, "''");
  }
}
