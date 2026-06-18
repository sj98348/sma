export const FlowConfig = {
  cogniteListFlowUrlDefault:
    "https://92090669134ce372b182b6f53013f4.0b.environment.api.powerplatform.com:443/powerautomate/automations/direct/workflows/885b48fbd5614da8ac7a7b672a4404d6/triggers/manual/paths/invoke?api-version=1",
  cogniteContentFlowUrlDefault: "",

  // Create these as Dataverse Environment Variable Definition schema names
  // to make endpoint changes without code deployment.
  cogniteListFlowUrlSchemaName: "ngmm_cognitelistflowurl",
  cogniteContentFlowUrlSchemaName: "ngmm_cognitecontentflowurl"
};
