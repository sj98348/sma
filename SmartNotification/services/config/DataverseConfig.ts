export const DataverseTables = {
  userPrimaryFloc: "ngmm_ngmmsmartnotificationsuserprimaryfloc",
  primaryFloc: "ngmm_ngmmsmartnotificationsprimaryfloc",
  plannerGroupPrimaryFloc: "ngmm_ngmmsmartnotificationsplannergrpprimaryfloc"
};

export const UserPrimaryFlocFields = {
  id: "ngmm_ngmmsmartnotificationsuserprimaryflocid",
  email: "ngmm_emailaddress",
  entraObjectId: "ngmm_entraobjectid",
  flocCode: "ngmm_floccode",
  plannerGroup: "ngmm_plannergroup"
};

export const PrimaryFlocFields = {
  id: "ngmm_ngmmsmartnotificationsprimaryflocid",
  name: "ngmm_newcolumn",
  longitude: "ngmm_longitude",
  latitude: "ngmm_latitude",
  geoSearchType: "ngmm_geosearchtype",
  flocName: "ngmm_flocname",
  flocCode: "ngmm_floccode",
  allowPlannerGroupRestrictions: "ngmm_allowplannergrouprestrictions",
  businessUnit: "ngmm_businessunit",
  businessUnitGroupLookup: "_ngmm_bugroup_value"
};

export const PlannerGroupPrimaryFlocFields = {
  id: "ngmm_ngmmsmartnotificationsplannergrpprimaryflocid",
  plannerGroupCode: "ngmm_plannergroupcode",
  plannerGroupDescription: "ngmm_plannergroupdescription",
  startAtFloc: "ngmm_startatfloc",
  startAtFlocName: "ngmm_startatflocname",
  businessUnit: "ngmm_businessunit"
};

export const EquipmentTables = {
  customerAsset: "msdyn_customerasset",
  functionalLocation: "msdyn_functionallocation"
};

export const EquipmentFields = {
  id: "msdyn_customerassetid",
  equipmentNumber: "ngmm_equipmentnumber",
  sortField: "ngmm_equipsortfield",
  sortName: "ngmm_sortname",
  description: "msdyn_name",
  functionalLocation: "_msdyn_functionallocation_value",
  functionalLocationFormatted: "_msdyn_functionallocation_value@OData.Community.Display.V1.FormattedValue",
  plannerGroup: "_ngmm_plannergroupid_value",
  catalogProfileCode: "_ngmm_catalogprofilecodeid_value",
  objectTypeCode: "ngmm_objecttypecode",
  maintenancePlant: "_ngmm_maintenanceplantid_value",
  mainWorkCenter: "_ngmm_mainworkcenteridone_value",
  abcIndicator: "ngmm_abcindicator",
  manufacturer: "ngmm_manufacturer",
  model: "ngmm_model",
  serialNumber: "ngmm_serialnumberone",
  latitude: "msdyn_latitude",
  longitude: "msdyn_longitude",
  equipmentCategory: "ngmm_equipmentcategory"
};


export const FunctionalLocationFields = {
  id: "msdyn_functionallocationid",
  name: "msdyn_name",
  parentFunctionalLocation: "msdyn_ParentFunctionalLocation",
  plannerGroupLookup: "_ngmm_plannergroupid_value",
  maintenancePlant: "ngmm_maintenanceplantdesc",
  description: "ngmm_description",
  mainWorkCenter: "ngmm_mainworkcenterdescr",
  plannerPlant: "ngmm_planningplantdescr",
  plannerGroup: "ngmm_plannergroupdesc",
  plantSection: "ngmm_plantsectiondescr"
};

export const EquipmentSearchConfig = {
  /** Maximum records returned for Deep Search mode */
  deepSearchMaxResults: 2000,
  /** Maximum records returned for Sort Field Starts With mode */
  sortStartsWithMaxResults: 2000,
  /** Minimum characters required before a search is allowed */
  minSearchLength: 3
};

export const NotificationTables = {
  notification: "incident"
};

export const ProjectDocumentTables = {
  projectDocument: "ngmm_projectdocument"
};

export const ProjectDocumentFields = {
  name: "ngmm_name",
  notificationLookup: "ngmm_notification",
  notificationBindNav: "ngmm_Notification",
  fileDocument: "ngmm_file_document",
  typeExtension: "ngmm_typeextension"
};

export const NotificationFields = {
  id: "incidentid",
  title: "title",
  description: "description",
  ticketNumber: "ticketnumber",
  longDescription: "ngmm_longdescription",
  notificationType: "ngmm_notificationtypecode",
  environment: "ngmm_environmentalid",
  safety: "ngmm_safetyid",
  equipmentCategory: "ngmm_equipmentcategoryid",
  requirement: "ngmm_requirement",
  other: "ngmm_other",
  tarRequired: "ngmm_tarrequired",
  regulatory: "ngmm_regulatory",
  longTermShutdown: "ngmm_longtermshutdownrequired",
  maintenanceActivityType: "ngmm_maintenanceactivitytypeid",
  requiredEndDate: "ngmm_requiredenddate",
  requiredStartDate: "ngmm_requiredstartdate",
  malfunctionStart: "ngmm_malfunctionstarttime",
  malfunctionEnd: "ngmm_malfunctionendtime",
  notificationDate: "ngmm_notificationdate",
  timeDateStamp: "ngmm_timedatestamp",
  status: "statuscode",
  notificationStatus: "ngmm_notificationstatus",
  process: "processid",
  duplicateChecked: "ngmm_hasduplicatechecked",
  customer: "_customerid_value",
  equipmentAsset: "ngmm_customerassetid",
  equipmentAssetLookup: "_ngmm_customerassetid_value",
  fsmFunctionalLocation: "ngmm_functionallocationid",
  functionalLocation: "msdyn_FunctionalLocation",
  reportedBy: "ngmm_userid",
  submittedBy: "ngmm_submittedbyid",
  planningPlant: "ngmm_planningplantid",
  workCenterPlant: "ngmm_workcenterplantid",
  plannerGroup: "ngmm_plannergroupid",
  maintenancePlant: "ngmm_maintenanceplantid",
  mainWorkCenter: "ngmm_mainworkcenterid",
  cancelReason: "ngmm_cancelreason",
  holdReason: "ngmm_holdreason",
  sendBackReason: "ngmm_sendbackreason",
  approvedBy: "ngmm_approvedbyid",
  history: "ngmm_historicalsummaryofequipment"
};

export const NotificationOptionTables = {
  stringMap: "stringmap",
  maintenanceActivityType: "ngmm_maintenanceactivitytype",
  riskDescription: "ngmm_riskdescription",
  businessUnitException: "ngmm_ngmmsmartnotificationsbusinessunitexceptions"
};

export const NotificationOptionFields = {
  stringMap: {
    attributeName: "attributename",
    attributeValue: "attributevalue",
    label: "value",
    languageCode: "langid",
    objectTypeCode: "objecttypecode"
  },
  maintenanceActivityType: {
    id: "ngmm_maintenanceactivitytypeid",
    activityType: "ngmm_maintenanceactivitytype",
    name: "ngmm_name",
    description: "ngmm_description",
    businessUnitCodes: "ngmm_businessunitcodes"
  },
  riskDescription: {
    id: "ngmm_riskdescriptionid",
    description: "ngmm_name",
    riskElement: "ngmm_riskelement",
    businessUnit: "ngmm_businessunit",
    priority: "ngmm_riskpriority",
    businessUnitGroupLookup: "_ngmm_bugroup_value"
  },
  businessUnitException: {
    businessUnit: "ngmm_businessunit",
    behavior: "ngmm_behavior",
    fieldName: "ngmm_fieldname",
    stateCode: "statecode"
  }
};
