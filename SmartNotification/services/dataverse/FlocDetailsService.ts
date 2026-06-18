import { IInputs } from "../../generated/ManifestTypes";
import { FlocDetailsItem } from "../../models/FlocModels";
import {
  EquipmentTables,
  FunctionalLocationFields
} from "../config/DataverseConfig";
import { DataverseRepository } from "./DataverseRepository";

export class FlocDetailsService {
  public static async getFlocDetailsById(
    context: ComponentFramework.Context<IInputs>,
    functionalLocationId: string
  ): Promise<FlocDetailsItem | null> {
    if (!functionalLocationId) {
      return null;
    }

    const cleanFunctionalLocationId = functionalLocationId.replace(/[{}]/g, "");

    const query =
      `?$select=${FunctionalLocationFields.id},` +
      `${FunctionalLocationFields.name},` +
      `${FunctionalLocationFields.maintenancePlant},` +
      `${FunctionalLocationFields.description},` +
      `${FunctionalLocationFields.mainWorkCenter},` +
      `${FunctionalLocationFields.plannerPlant},` +
      `${FunctionalLocationFields.plannerGroup},` +
      `${FunctionalLocationFields.plantSection}`;

    const row = await DataverseRepository.retrieve(
      context,
      EquipmentTables.functionalLocation,
      cleanFunctionalLocationId,
      query
    );

    if (!row) {
      return null;
    }

    return this.mapRow(row);
  }

  public static async getFlocDetailsByName(
    context: ComponentFramework.Context<IInputs>,
    functionalLocationName: string
  ): Promise<FlocDetailsItem | null> {
    if (!functionalLocationName) {
      return null;
    }

    const escapedName = functionalLocationName.replace(/'/g, "''");

    const query =
      `?$select=${FunctionalLocationFields.id},` +
      `${FunctionalLocationFields.name},` +
      `${FunctionalLocationFields.maintenancePlant},` +
      `${FunctionalLocationFields.description},` +
      `${FunctionalLocationFields.mainWorkCenter},` +
      `${FunctionalLocationFields.plannerPlant},` +
      `${FunctionalLocationFields.plannerGroup},` +
      `${FunctionalLocationFields.plantSection}` +
      `&$filter=${FunctionalLocationFields.name} eq '${escapedName}'` +
      `&$top=1`;

    const result = await DataverseRepository.retrieveMultiple(
      context,
      EquipmentTables.functionalLocation,
      query
    );

    if (!result.entities || result.entities.length === 0) {
      return null;
    }

    return this.mapRow(result.entities[0]);
  }

  private static mapRow(row: ComponentFramework.WebApi.Entity): FlocDetailsItem {
    return {
      id: String(row[FunctionalLocationFields.id] || ""),
      name: String(row[FunctionalLocationFields.name] || ""),
      maintenancePlant: this.getValue(row, FunctionalLocationFields.maintenancePlant),
      description: this.getValue(row, FunctionalLocationFields.description),
      mainWorkCenter: this.getValue(row, FunctionalLocationFields.mainWorkCenter),
      plannerPlant: this.getValue(row, FunctionalLocationFields.plannerPlant),
      plannerGroup: this.getValue(row, FunctionalLocationFields.plannerGroup),
      plantSection: this.getValue(row, FunctionalLocationFields.plantSection)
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
}
