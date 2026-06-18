import { IInputs } from "../../generated/ManifestTypes";
import { EquipmentItem } from "../../models/EquipmentModels";
import {
  EquipmentFields,
  EquipmentTables,
  EquipmentSearchConfig
} from "../config/DataverseConfig";
import { DataverseRepository } from "./DataverseRepository";

export type EquipmentSearchMode = "sortStartsWith" | "deepSearch";

export class EquipmentService {
  // Navigation property name on msdyn_customerasset for the functional
  // location lookup — used to scope queries to the user's primary FLOC.
  private static readonly FLOC_NAV_PROPERTY = "msdyn_FunctionalLocation";
  private static readonly FLOC_NAME_FIELD = "msdyn_name";
// Retrieves equipment for a given functional location, identified by ID or name
// (This function allows filtering by either the functional location ID or name and used in Functional Location.tsx).
  public static async getEquipmentForFunctionalLocation(
    context: ComponentFramework.Context<IInputs>,
    functionalLocationId: string,
    functionalLocationName?: string,
    maxResults = 250
  ): Promise<EquipmentItem[]> {
    const normalizedId = (functionalLocationId || "").replace(/[{}]/g, "").trim();
    const normalizedName = (functionalLocationName || "").trim();

    if (!normalizedId && !normalizedName) {
      return [];
    }

    const filters: string[] = [];

    if (normalizedId) {
      filters.push(`${EquipmentFields.functionalLocation} eq ${normalizedId}`);
    }

    if (normalizedName) {
      filters.push(
        `${this.FLOC_NAV_PROPERTY}/${this.FLOC_NAME_FIELD} eq '${this.escapeODataValue(normalizedName)}'`
      );
    }

    const safeTop = Math.min(Math.max(maxResults, 1), 500);
    const query =
      `?$select=${this.getEquipmentSelect()}` +
      `&$filter=${filters.join(" or ")}` +
      `&$orderby=${EquipmentFields.description} asc` +
      `&$top=${safeTop}`;

    const result = await DataverseRepository.retrieveMultiple(
      context,
      EquipmentTables.customerAsset,
      query
    );

    return result.entities.map((row) => this.mapRow(row));
  }


  public static async searchEquipmentFromDataverse(
    context: ComponentFramework.Context<IInputs>,
    searchText: string,
    searchMode: EquipmentSearchMode = "deepSearch",
    flocCode?: string
  ): Promise<EquipmentItem[]> {
    const search = searchText.trim();

    if (search.length < 3) {
      return [];
    }

    const escapedSearch = this.escapeODataValue(search);
    const searchWithZero = search.startsWith("0") ? search : `0${search}`;
    const escapedSearchWithZero = this.escapeODataValue(searchWithZero);

    // Scope to user's primary FLOC :
    // Filter(StartsWith(msdyn_FunctionalLocation.msdyn_name, var_primaryFunctionalLocation))
    const flocScope =
      flocCode && flocCode.trim()
        ? `startswith(${this.FLOC_NAV_PROPERTY}/${this.FLOC_NAME_FIELD},'${this.escapeODataValue(flocCode.trim())}') and `
        : "";

    const isSortStartsWith = searchMode === "sortStartsWith";
    const fieldFilter = isSortStartsWith
      ? `(startswith(${EquipmentFields.sortField},'${escapedSearch}') or ` +
        `startswith(${EquipmentFields.sortField},'${escapedSearchWithZero}') or ` +
        `startswith(${EquipmentFields.sortName},'${escapedSearch}') or ` +
        `startswith(${EquipmentFields.sortName},'${escapedSearchWithZero}'))`
      : `(contains(${EquipmentFields.description},'${escapedSearch}') or ` +
        `contains(${EquipmentFields.sortField},'${escapedSearch}') or ` +
        `contains(${EquipmentFields.sortField},'${escapedSearchWithZero}') or ` +
        `contains(${EquipmentFields.sortName},'${escapedSearch}') or ` +
        `contains(${EquipmentFields.sortName},'${escapedSearchWithZero}'))`;

    const top = isSortStartsWith
      ? EquipmentSearchConfig.sortStartsWithMaxResults
      : EquipmentSearchConfig.deepSearchMaxResults;

    const query =
      `?$select=${this.getEquipmentSelect()}` +
      `&$filter=${flocScope}${fieldFilter}` +
      `&$orderby=${EquipmentFields.description} asc` +
      `&$top=${top}`;

    const result = await DataverseRepository.retrieveMultiple(
      context,
      EquipmentTables.customerAsset,
      query
    );

    if (isSortStartsWith) {
      return result.entities.map((row) => this.mapRow(row));
    }

    const seenEquipmentIds = new Set<string>();
    const uniqueRows: ComponentFramework.WebApi.Entity[] = [];

    for (const row of result.entities) {
      const id = String(row[EquipmentFields.id] || "").toLowerCase();
      if (!id || seenEquipmentIds.has(id)) {
        continue;
      }

      seenEquipmentIds.add(id);
      uniqueRows.push(row);
    }

    return uniqueRows.map((row) => this.mapRow(row));
  }

  private static mapRow(row: ComponentFramework.WebApi.Entity): EquipmentItem {
    return {
      id: String(row[EquipmentFields.id] || ""),
      equipmentNumber: String(row[EquipmentFields.equipmentNumber] || ""),
      description: String(row[EquipmentFields.description] || ""),
      sortField: String(row[EquipmentFields.sortField] || ""),
      sortName: String(row[EquipmentFields.sortName] || ""),

      functionalLocationId: String(
        row[EquipmentFields.functionalLocation] || ""
      ),

      functionalLocationName: this.getValue(
        row,
        EquipmentFields.functionalLocation,
        EquipmentFields.functionalLocationFormatted
      ),

      plannerGroupId: String(row[EquipmentFields.plannerGroup] || ""),

      plannerGroupName: this.getValue(row, EquipmentFields.plannerGroup),

      catalogProfileCode:
        this.getValue(row, EquipmentFields.catalogProfileCode) ||
        String(row[EquipmentFields.catalogProfileCode] || ""),

      objectTypeCode:
        this.getValue(row, EquipmentFields.objectTypeCode) ||
        String(row[EquipmentFields.objectTypeCode] || ""),

      maintenancePlant: this.getValue(row, EquipmentFields.maintenancePlant),
      mainWorkCenter: this.getValue(row, EquipmentFields.mainWorkCenter),
      abcIndicator: this.getValue(row, EquipmentFields.abcIndicator),
      manufacturer: this.getValue(row, EquipmentFields.manufacturer),
      model: this.getValue(row, EquipmentFields.model),
      serialNumber: this.getValue(row, EquipmentFields.serialNumber)
    };
  }

  private static getValue(
    row: ComponentFramework.WebApi.Entity,
    fieldName: string,
    formattedFieldName?: string
  ): string {
    const explicitFormattedField = (formattedFieldName || "").trim();

    return String(
      (explicitFormattedField ? row[explicitFormattedField] : undefined) ||
        row[`${fieldName}@OData.Community.Display.V1.FormattedValue`] ||
        row[fieldName] ||
        ""
    );
  }

  private static escapeODataValue(value: string): string {
    return value.replace(/'/g, "''");
  }

  private static getEquipmentSelect(): string {
    return (
      `${EquipmentFields.id},` +
      `${EquipmentFields.equipmentNumber},` +
      `${EquipmentFields.description},` +
      `${EquipmentFields.sortField},` +
      `${EquipmentFields.sortName},` +
      `${EquipmentFields.functionalLocation},` +
      `${EquipmentFields.plannerGroup},` +
      `${EquipmentFields.catalogProfileCode},` +
      `${EquipmentFields.objectTypeCode},` +
      `${EquipmentFields.maintenancePlant},` +
      `${EquipmentFields.mainWorkCenter},` +
      `${EquipmentFields.abcIndicator},` +
      `${EquipmentFields.manufacturer},` +
      `${EquipmentFields.model},` +
      `${EquipmentFields.serialNumber}`
    );
  }
}
