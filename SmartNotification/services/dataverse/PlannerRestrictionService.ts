import { IInputs } from "../../generated/ManifestTypes";
import { SelectedLocation } from "../../models/LocationModels";
import {
  DataverseTables,
  PlannerGroupPrimaryFlocFields,
  PrimaryFlocFields,
  UserPrimaryFlocFields
} from "../config/DataverseConfig";
import { DataverseRepository } from "./DataverseRepository";
import { UserPrimaryFlocService } from "./UserPrimaryFlocService";

export interface PlannerRestrictionContext {
  isRestricted: boolean;
  plannerGroup: string;
  plannerGroupCode: string;
  startAtFloc: string;
  startAtFlocName: string;
}

interface PlannerGroupPrimaryFlocRow {
  plannerGroupCode: string;
  plannerGroupDescription: string;
  startAtFloc: string;
  startAtFlocName: string;
  businessUnit: string;
}

export class PlannerRestrictionService {
  public static async getContext(
    context: ComponentFramework.Context<IInputs>,
    selectedLocation: SelectedLocation
  ): Promise<PlannerRestrictionContext> {
    const user = await UserPrimaryFlocService.getLoggedInUser(context);
    const userRecord = await this.getUserPrimaryFlocRecord(context, user.email);
    const plannerGroup = (userRecord?.plannerGroup || "").trim().toUpperCase();

    const restrictionEnabled = await this.getRestrictionFlag(
      context,
      selectedLocation.flocCode || userRecord?.flocCode || ""
    );

    if (!restrictionEnabled || !plannerGroup || plannerGroup === "-") {
      return {
        isRestricted: false,
        plannerGroup,
        plannerGroupCode: "",
        startAtFloc: "",
        startAtFlocName: ""
      };
    }

    const businessUnit = (selectedLocation.bu || "").trim();
    const rows = await this.getPlannerGroupPrimaryFlocRows(context);
    const match = rows.find((row) => {
      const businessUnitMatches = !businessUnit || row.businessUnit === businessUnit;
      return (
        businessUnitMatches &&
        row.plannerGroupDescription.trim().toUpperCase() === plannerGroup
      );
    });

    if (!match) {
      return {
        isRestricted: false,
        plannerGroup,
        plannerGroupCode: "",
        startAtFloc: "",
        startAtFlocName: ""
      };
    }

    return {
      isRestricted: true,
      plannerGroup,
      plannerGroupCode: match.plannerGroupCode,
      startAtFloc: match.startAtFloc,
      startAtFlocName: match.startAtFlocName
    };
  }

  private static async getUserPrimaryFlocRecord(
    context: ComponentFramework.Context<IInputs>,
    email: string
  ): Promise<{ flocCode: string; plannerGroup: string } | null> {
    if (!email) {
      return null;
    }

    const query =
      `?$select=${UserPrimaryFlocFields.flocCode},${UserPrimaryFlocFields.plannerGroup}` +
      `&$filter=${UserPrimaryFlocFields.email} eq '${this.escapeODataText(email)}'` +
      "&$top=1";

    const result = await DataverseRepository.retrieveMultiple(
      context,
      DataverseTables.userPrimaryFloc,
      query
    );

    if (result.entities.length === 0) {
      return null;
    }

    return {
      flocCode: String(result.entities[0][UserPrimaryFlocFields.flocCode] || "").trim(),
      plannerGroup: String(result.entities[0][UserPrimaryFlocFields.plannerGroup] || "").trim()
    };
  }

  private static async getRestrictionFlag(
    context: ComponentFramework.Context<IInputs>,
    flocCode: string
  ): Promise<boolean> {
    const normalizedFlocCode = (flocCode || "").trim();
    if (!normalizedFlocCode) {
      return false;
    }

    const query =
      `?$select=${PrimaryFlocFields.allowPlannerGroupRestrictions}` +
      `&$filter=${PrimaryFlocFields.flocCode} eq '${this.escapeODataText(normalizedFlocCode)}'` +
      "&$top=1";

    const result = await DataverseRepository.retrieveMultiple(
      context,
      DataverseTables.primaryFloc,
      query
    );

    if (result.entities.length === 0) {
      return false;
    }

    const rawValue = result.entities[0][PrimaryFlocFields.allowPlannerGroupRestrictions];
    return rawValue === true || rawValue === 1 || String(rawValue).toLowerCase() === "true";
  }

  private static async getPlannerGroupPrimaryFlocRows(
    context: ComponentFramework.Context<IInputs>
  ): Promise<PlannerGroupPrimaryFlocRow[]> {
    const query =
      `?$select=${PlannerGroupPrimaryFlocFields.plannerGroupCode},` +
      `${PlannerGroupPrimaryFlocFields.plannerGroupDescription},` +
      `${PlannerGroupPrimaryFlocFields.startAtFloc},` +
      `${PlannerGroupPrimaryFlocFields.startAtFlocName},` +
      `${PlannerGroupPrimaryFlocFields.businessUnit}` +
      "&$filter=statecode eq 0" +
      `&$top=250`;

    const result = await DataverseRepository.retrieveMultiple(
      context,
      DataverseTables.plannerGroupPrimaryFloc,
      query
    );

    return result.entities.map((row) => ({
      plannerGroupCode: String(row[PlannerGroupPrimaryFlocFields.plannerGroupCode] || "").trim(),
      plannerGroupDescription: String(
        row[PlannerGroupPrimaryFlocFields.plannerGroupDescription] || ""
      ).trim(),
      startAtFloc: String(row[PlannerGroupPrimaryFlocFields.startAtFloc] || "").trim(),
      startAtFlocName: String(row[PlannerGroupPrimaryFlocFields.startAtFlocName] || "").trim(),
      businessUnit: String(
        row[
          `${PlannerGroupPrimaryFlocFields.businessUnit}@OData.Community.Display.V1.FormattedValue`
        ] || row[PlannerGroupPrimaryFlocFields.businessUnit] || ""
      ).trim()
    }));
  }

  private static escapeODataText(value: string): string {
    return value.replace(/'/g, "''");
  }
}