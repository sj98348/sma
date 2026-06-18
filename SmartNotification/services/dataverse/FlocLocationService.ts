import { IInputs } from "../../generated/ManifestTypes";
import { LocationOption } from "../../models/LocationModels";
import {
  EquipmentTables,
  DataverseTables,
  FunctionalLocationFields,
  PrimaryFlocFields
} from "../config/DataverseConfig";
import { DataverseRepository } from "./DataverseRepository";

export interface FunctionalLocationDrilldownNode {
  id: string;
  floc: string;
  description: string;
  plannerGroup: string;
  plannerGroupCode: string;
  parentFloc: string;
}

export interface FunctionalLocationDrilldownResult {
  current: FunctionalLocationDrilldownNode;
  children: FunctionalLocationDrilldownNode[];
}

export class FlocLocationService {
  public static async getFunctionalLocationDrilldown(
    context: ComponentFramework.Context<IInputs>,
    currentFloc: string
  ): Promise<FunctionalLocationDrilldownResult> {
    const normalizedFloc = (currentFloc || "").trim();
    if (!normalizedFloc) {
      return {
        current: {
          id: "",
          floc: "",
          description: "",
          plannerGroup: "",
          plannerGroupCode: "",
          parentFloc: ""
        },
        children: []
      };
    }

    try {
      const rows = await this.getFunctionalLocationRowsByParentRelation(
        context,
        normalizedFloc
      );

      return this.buildDrilldownResult(rows, normalizedFloc);
    } catch {
      try {
        const rows = await this.getFunctionalLocationRowsByPrefix(context, normalizedFloc);
        return this.buildDrilldownResult(rows, normalizedFloc);
      } catch {
        return {
          current: {
            id: "",
            floc: normalizedFloc,
            description: "",
            plannerGroup: "",
            plannerGroupCode: "",
            parentFloc: ""
          },
          children: []
        };
      }
    }
  }

  public static async getLocationByFlocCode(
    context: ComponentFramework.Context<IInputs>,
    flocCode: string
  ): Promise<LocationOption | null> {
    const normalizedFlocCode = (flocCode || "").trim();

    if (!normalizedFlocCode) {
      return null;
    }

    const query =
      `?$select=${PrimaryFlocFields.id},${PrimaryFlocFields.name},` +
      `${PrimaryFlocFields.longitude},${PrimaryFlocFields.latitude},` +
      `${PrimaryFlocFields.geoSearchType},${PrimaryFlocFields.flocName},` +
      `${PrimaryFlocFields.flocCode},${PrimaryFlocFields.businessUnit},${PrimaryFlocFields.businessUnitGroupLookup}` +
      `&$filter=${PrimaryFlocFields.flocCode} eq '${this.escapeODataText(
        normalizedFlocCode
      )}'` +
      `&$top=1`;

    const result = await DataverseRepository.retrieveMultiple(
      context,
      DataverseTables.primaryFloc,
      query
    );

    if (result.entities.length === 0) {
      return null;
    }

    return this.mapRowToLocation(result.entities[0]);
  }

  public static async getAllLocations(
    context: ComponentFramework.Context<IInputs>
  ): Promise<LocationOption[]> {
    const query =
      `?$select=${PrimaryFlocFields.id},${PrimaryFlocFields.name},` +
      `${PrimaryFlocFields.longitude},${PrimaryFlocFields.latitude},` +
      `${PrimaryFlocFields.geoSearchType},${PrimaryFlocFields.flocName},` +
      `${PrimaryFlocFields.flocCode},${PrimaryFlocFields.businessUnit},${PrimaryFlocFields.businessUnitGroupLookup}` +
      `&$orderby=${PrimaryFlocFields.name} asc`;

    const result = await DataverseRepository.retrieveMultiple(
      context,
      DataverseTables.primaryFloc,
      query
    );

    const mappedLocations: LocationOption[] = result.entities.map((row) =>
      this.mapRowToLocation(row)
    );

    return mappedLocations.sort((a, b) =>
      (a.flocName || a.name || a.flocCode || "").localeCompare(
        b.flocName || b.name || b.flocCode || ""
      )
    );
  }

  public static getDistinctBUs(locations: LocationOption[]): string[] {
    return Array.from(
      new Set(
        locations
          .map((location) => location.bu)
          .filter((bu) => bu)
      )
    ).sort();
  }

  public static filterByBU(
    locations: LocationOption[],
    bu: string
  ): LocationOption[] {
    const selectedBu = this.normalizeText(bu);

    return locations.filter(
      (location) => this.normalizeText(location.bu) === selectedBu
    );
  }

  public static filterByText(
    locations: LocationOption[],
    text: string
  ): LocationOption[] {
    const search = this.normalizeText(text);

    if (!search) {
      return locations;
    }

    return locations.filter(
      (location) =>
        this.normalizeText(location.name).includes(search) ||
        this.normalizeText(location.flocName || "").includes(search) ||
        this.normalizeText(location.flocCode).includes(search)
    );
  }

  public static filterNearMe(
    locations: LocationOption[],
    latitude: number,
    longitude: number,
    radiusMiles: number
  ): LocationOption[] {
    return locations.filter((location) => {
      if (!location.latitude || !location.longitude) {
        return false;
      }

      const distance = this.calculateDistanceMiles(
        latitude,
        longitude,
        location.latitude,
        location.longitude
      );

      return distance <= radiusMiles;
    });
  }

  private static calculateDistanceMiles(
    lat1: number,
    lon1: number,
    lat2: number,
    lon2: number
  ): number {
    const earthRadiusMiles = 3958.8;
    const dLat = this.toRadians(lat2 - lat1);
    const dLon = this.toRadians(lon2 - lon1);

    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(this.toRadians(lat1)) *
        Math.cos(this.toRadians(lat2)) *
        Math.sin(dLon / 2) *
        Math.sin(dLon / 2);

    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

    return earthRadiusMiles * c;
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

  private static toRadians(value: number): number {
    return value * (Math.PI / 180);
  }

  private static normalizeText(value?: string): string {
    return (value || "").trim().toLowerCase();
  }

  private static async getFunctionalLocationRowsByParentRelation(
    context: ComponentFramework.Context<IInputs>,
    floc: string
  ): Promise<FunctionalLocationDrilldownNode[]> {
    const escapedFloc = this.escapeODataText(floc);
    const query =
      `?$select=${FunctionalLocationFields.id},${FunctionalLocationFields.name},${FunctionalLocationFields.description},${FunctionalLocationFields.plannerGroup}` +
      `,${FunctionalLocationFields.plannerGroupLookup}` +
      `&$expand=${FunctionalLocationFields.parentFunctionalLocation}($select=${FunctionalLocationFields.name})` +
      `&$filter=${FunctionalLocationFields.name} eq '${escapedFloc}' or ${FunctionalLocationFields.parentFunctionalLocation}/${FunctionalLocationFields.name} eq '${escapedFloc}'` +
      `&$orderby=${FunctionalLocationFields.name} asc` +
      "&$top=250";

    const result = await DataverseRepository.retrieveMultiple(
      context,
      EquipmentTables.functionalLocation,
      query
    );

    return result.entities.map((row) => this.mapFunctionalLocationRow(row));
  }

  private static async getFunctionalLocationRowsByPrefix(
    context: ComponentFramework.Context<IInputs>,
    floc: string
  ): Promise<FunctionalLocationDrilldownNode[]> {
    const escapedFloc = this.escapeODataText(floc);
    const query =
      `?$select=${FunctionalLocationFields.id},${FunctionalLocationFields.name},${FunctionalLocationFields.description},${FunctionalLocationFields.plannerGroup}` +
      `,${FunctionalLocationFields.plannerGroupLookup}` +
      `&$filter=startswith(${FunctionalLocationFields.name},'${escapedFloc}')` +
      `&$orderby=${FunctionalLocationFields.name} asc` +
      "&$top=500";

    const result = await DataverseRepository.retrieveMultiple(
      context,
      EquipmentTables.functionalLocation,
      query
    );

    return result.entities.map((row) => this.mapFunctionalLocationRow(row));
  }

  private static buildDrilldownResult(
    rows: FunctionalLocationDrilldownNode[],
    normalizedFloc: string
  ): FunctionalLocationDrilldownResult {
    const validRows = rows.filter((row) => Boolean(row.floc));
    const current =
      validRows.find((row) => row.floc.toLowerCase() === normalizedFloc.toLowerCase()) || {
        id: "",
        floc: normalizedFloc,
        description: "",
        plannerGroup: "",
        plannerGroupCode: "",
        parentFloc: ""
      };

    const children = validRows.filter(
      (row) => row.parentFloc.toLowerCase() === normalizedFloc.toLowerCase()
    );

    if (children.length > 0 || current.id) {
      return { current, children };
    }

    const currentDepth = this.getFlocDepth(normalizedFloc);
    const childPrefix = `${normalizedFloc}-`.toLowerCase();
    const prefixChildren = validRows.filter((row) => {
      const rowFloc = row.floc.toLowerCase();
      return (
        rowFloc.startsWith(childPrefix) &&
        this.getFlocDepth(row.floc) === currentDepth + 1
      );
    });

    return { current, children: prefixChildren };
  }

  private static getFlocDepth(value: string): number {
    return (value || "")
      .split("-")
      .map((segment) => segment.trim())
      .filter(Boolean).length;
  }

  private static mapFunctionalLocationRow(
    row: ComponentFramework.WebApi.Entity
  ): FunctionalLocationDrilldownNode {
    const parentRecord = row[
      FunctionalLocationFields.parentFunctionalLocation
    ] as ComponentFramework.WebApi.Entity | undefined;

    return {
      id: String(row[FunctionalLocationFields.id] || "").trim(),
      floc: String(row[FunctionalLocationFields.name] || "").trim(),
      description: this.getValue(row, FunctionalLocationFields.description),
      plannerGroup: this.getValue(row, FunctionalLocationFields.plannerGroup),
      plannerGroupCode: this.getValue(row, FunctionalLocationFields.plannerGroupLookup),
      parentFloc: String(parentRecord?.[FunctionalLocationFields.name] || "").trim()
    };
  }

  private static mapRowToLocation(
    row: ComponentFramework.WebApi.Entity
  ): LocationOption {
    const name =
      this.getValue(row, PrimaryFlocFields.flocName) ||
      this.getValue(row, PrimaryFlocFields.name) ||
      this.getValue(row, PrimaryFlocFields.flocCode);

    return {
      id: String(row[PrimaryFlocFields.id] || ""),
      name,
      bu: this.getValue(row, PrimaryFlocFields.businessUnit),
      flocCode: String(row[PrimaryFlocFields.flocCode] || ""),
      buGroupId: String(row[PrimaryFlocFields.businessUnitGroupLookup] || ""),
      flocName: name,
      // Use formatted value first (same behavior Canvas Text(...) uses)
      // so checks like "No Geo Search" work reliably for choice fields.
      geoSearchType: this.getValue(row, PrimaryFlocFields.geoSearchType),
      latitude: this.getNumber(row, PrimaryFlocFields.latitude),
      longitude: this.getNumber(row, PrimaryFlocFields.longitude)
    };
  }

  private static escapeODataText(value: string): string {
    return value.replace(/'/g, "''");
  }
}
