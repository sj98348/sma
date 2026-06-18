import { IInputs } from "../../generated/ManifestTypes";
import { EquipmentItem } from "../../models/EquipmentModels";
import {
  EquipmentFields,
  EquipmentTables
} from "../config/DataverseConfig";
import { DataverseRepository } from "./DataverseRepository";

export interface GeoSearchRequest {
  latitude: number;
  longitude: number;
  radiusFeet: number;
  equipmentCategory?: string;
}

export class GeoEquipmentService {
  private static readonly MAX_RESULT_COUNT = 2000;
  private static readonly TYPE_MISMATCH_ERROR_TEXT =
    "binary operator with incompatible types";

  public static async findEquipmentNearLocation(
    context: ComponentFramework.Context<IInputs>,
    request: GeoSearchRequest
  ): Promise<EquipmentItem[]> {
    const latitudeOffset = request.radiusFeet / 364000;
    const longitudeOffset = request.radiusFeet / 228200;

    const latitudeMin = request.latitude - latitudeOffset;
    const latitudeMax = request.latitude + latitudeOffset;
    const longitudeMin = request.longitude - longitudeOffset;
    const longitudeMax = request.longitude + longitudeOffset;

    const select =
      `${EquipmentFields.id},` +
      `${EquipmentFields.equipmentNumber},` +
      `${EquipmentFields.description},` +
      `${EquipmentFields.sortField},` +
      `${EquipmentFields.sortName},` +
      `${EquipmentFields.functionalLocation},` +
      `${EquipmentFields.catalogProfileCode},` +
      `${EquipmentFields.objectTypeCode},` +
      `${EquipmentFields.latitude},` +
      `${EquipmentFields.longitude},` +
      `${EquipmentFields.equipmentCategory}`;

    const result = await this.retrieveWithTypeFallback(
      context,
      select,
      latitudeMin,
      latitudeMax,
      longitudeMin,
      longitudeMax
    );

    const categoryFilter = (request.equipmentCategory || "").trim().toLowerCase();

    return result.entities
      .map((row) => this.mapRow(row))
      .filter((item) => {
        return item.latitude !== undefined && item.longitude !== undefined;
      })
      .filter((item) => {
        const itemLatitude = item.latitude as number;
        const itemLongitude = item.longitude as number;

        // Keep parity with Canvas math by enforcing the exact bbox in-memory.
        return (
          itemLatitude >= latitudeMin &&
          itemLatitude <= latitudeMax &&
          itemLongitude >= longitudeMin &&
          itemLongitude <= longitudeMax
        );
      })
      .filter((item) => {
        if (!categoryFilter) {
          return true;
        }

        // Canvas parity: category filtering is exact on Equipment Category.
        return (item.equipmentCategory || "").toLowerCase() === categoryFilter;
      })
      .slice(0, this.MAX_RESULT_COUNT);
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
        EquipmentFields.functionalLocation
      ),

      plannerGroupId: "",
      plannerGroupName: "",

      catalogProfileCode:
        this.getValue(row, EquipmentFields.catalogProfileCode) ||
        String(row[EquipmentFields.catalogProfileCode] || ""),

      objectTypeCode:
        this.getValue(row, EquipmentFields.objectTypeCode) ||
        String(row[EquipmentFields.objectTypeCode] || ""),

      equipmentCategory:
        this.getValue(row, EquipmentFields.equipmentCategory) ||
        String(row[EquipmentFields.equipmentCategory] || ""),

      latitude: this.getNumber(row, EquipmentFields.latitude),
      longitude: this.getNumber(row, EquipmentFields.longitude)
    };
  }

  private static getValue(
    row: ComponentFramework.WebApi.Entity,
    fieldName: string
  ): string {
    return String(
      row[`${fieldName}@OData.Community.Display.V1.FormattedValue`] ||
        row[fieldName] ||
        ""
    );
  }

  private static getNumber(
    row: ComponentFramework.WebApi.Entity,
    fieldName: string
  ): number | undefined {
    const value = row[fieldName];

    if (value === undefined || value === null || value === "") {
      return undefined;
    }

    const parsed = Number(value);

    return Number.isFinite(parsed) ? parsed : undefined;
  }

  private static async retrieveWithTypeFallback(
    context: ComponentFramework.Context<IInputs>,
    select: string,
    latitudeMin: number,
    latitudeMax: number,
    longitudeMin: number,
    longitudeMax: number
  ): Promise<ComponentFramework.WebApi.RetrieveMultipleResponse> {
    const doubleQuery = this.buildQuery(
      select,
      latitudeMin,
      latitudeMax,
      longitudeMin,
      longitudeMax,
      this.toDoubleLiteral
    );

    try {
      return await DataverseRepository.retrieveMultiple(
        context,
        EquipmentTables.customerAsset,
        doubleQuery
      );
    } catch (doubleError) {
      if (!this.isTypeMismatchError(doubleError)) {
        throw doubleError;
      }
    }

    const decimalQuery = this.buildQuery(
      select,
      latitudeMin,
      latitudeMax,
      longitudeMin,
      longitudeMax,
      this.toDecimalLiteral
    );

    try {
      return await DataverseRepository.retrieveMultiple(
        context,
        EquipmentTables.customerAsset,
        decimalQuery
      );
    } catch (decimalError) {
      if (!this.isTypeMismatchError(decimalError)) {
        throw decimalError;
      }
    }

    const noRangeQuery =
      `?$select=${select}` +
      `&$filter=${EquipmentFields.latitude} ne null and ` +
      `${EquipmentFields.longitude} ne null` +
      `&$orderby=${EquipmentFields.description} asc` +
      `&$top=${this.MAX_RESULT_COUNT}`;

    return DataverseRepository.retrieveMultiple(
      context,
      EquipmentTables.customerAsset,
      noRangeQuery
    );
  }

  private static buildQuery(
    select: string,
    latitudeMin: number,
    latitudeMax: number,
    longitudeMin: number,
    longitudeMax: number,
    formatter: (value: number) => string
  ): string {
    const filter =
      `${EquipmentFields.latitude} ne null and ` +
      `${EquipmentFields.longitude} ne null and ` +
      `${EquipmentFields.latitude} ge ${formatter(latitudeMin)} and ` +
      `${EquipmentFields.latitude} le ${formatter(latitudeMax)} and ` +
      `${EquipmentFields.longitude} ge ${formatter(longitudeMin)} and ` +
      `${EquipmentFields.longitude} le ${formatter(longitudeMax)}`;

    return (
      `?$select=${select}` +
      `&$filter=${filter}` +
      `&$orderby=${EquipmentFields.description} asc` +
      `&$top=${this.MAX_RESULT_COUNT}`
    );
  }

  private static isTypeMismatchError(error: unknown): boolean {
    const message = error instanceof Error ? error.message : String(error || "");

    return message
      .toLowerCase()
      .includes(this.TYPE_MISMATCH_ERROR_TEXT);
  }

  private static toDoubleLiteral(value: number): string {
    // Latitude/longitude fields are floating-point in Dataverse, so force Edm.Double.
    // Canvas computes bounds with 8 decimal places.
    return `${value.toFixed(8)}E0`;
  }

  private static toDecimalLiteral(value: number): string {
    const valueText = value.toString();
    return valueText.includes(".") ? `${valueText}M` : `${valueText}.0M`;
  }
}
