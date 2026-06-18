import { IInputs } from "../../generated/ManifestTypes";

export class EnvironmentVariableService {
  private static readonly DEFINITION_TABLE = "environmentvariabledefinition";
  private static readonly VALUE_NAV_PROPERTY =
    "environmentvariabledefinition_environmentvariablevalue";
  private static readonly cache = new Map<string, string>();

  public static async getValue(
    context: ComponentFramework.Context<IInputs>,
    schemaName: string,
    fallbackValue = ""
  ): Promise<string> {
    const key = (schemaName || "").trim().toLowerCase();
    if (!key) {
      return fallbackValue;
    }

    if (this.cache.has(key)) {
      return this.cache.get(key) || fallbackValue;
    }

    try {
      const safeSchema = this.escapeODataValue(schemaName.trim());
      const query =
        "?$select=schemaname,defaultvalue" +
        `&$filter=schemaname eq '${safeSchema}'` +
        `&$expand=${this.VALUE_NAV_PROPERTY}($select=value)` +
        "&$top=1";

      const result = await context.webAPI.retrieveMultipleRecords(
        this.DEFINITION_TABLE,
        query
      );

      const first = result.entities[0] as
        | {
            defaultvalue?: string;
            [key: string]: unknown;
          }
        | undefined;

      const values = first?.[this.VALUE_NAV_PROPERTY] as
        | { value?: string }[]
        | undefined;

      const currentValue = String(values?.[0]?.value || "").trim();
      const defaultValue = String(first?.defaultvalue || "").trim();
      const resolved = currentValue || defaultValue || fallbackValue;

      this.cache.set(key, resolved);
      return resolved;
    } catch {
      this.cache.set(key, fallbackValue);
      return fallbackValue;
    }
  }

  private static escapeODataValue(value: string): string {
    return value.replace(/'/g, "''");
  }
}
