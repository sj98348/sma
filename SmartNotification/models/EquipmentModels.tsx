export interface EquipmentItem {
  id: string;
  equipmentNumber: string;
  description: string;
  sortField: string;
  sortName: string;
  functionalLocationId: string;
  functionalLocationName: string;
  plannerGroupId: string;
  plannerGroupName: string;
  catalogProfileCode: string;
  objectTypeCode: string;

  maintenancePlant?: string;
  mainWorkCenter?: string;
  abcIndicator?: string;
  manufacturer?: string;
  model?: string;
  serialNumber?: string;

  latitude?: number;
  longitude?: number;
  equipmentCategory?: string;
}