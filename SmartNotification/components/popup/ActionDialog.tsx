import * as React from "react";
import {
  ChoiceGroup,
  Dialog,
  DialogType,
  IChoiceGroupOption
} from "@fluentui/react";

import { EquipmentItem } from "../../models/EquipmentModels";

export type ActionDialogKey =
  | "newNotification"
  | "equipmentDetails"
  | "flocDetails"
  | "openNotifications"
  | "workHistory"
  | "cogniteDocuments"
  | "exit";

const ACTION_KEYS = new Set<ActionDialogKey>([
  "newNotification",
  "equipmentDetails",
  "flocDetails",
  "openNotifications",
  "workHistory",
  "cogniteDocuments",
  "exit"
]);

export const actionDialogOptions: IChoiceGroupOption[] = [
  { key: "newNotification", text: "New Notification" },
  { key: "equipmentDetails", text: "Equipment Details" },
  { key: "flocDetails", text: "FLOC Details" },
  { key: "openNotifications", text: "Open Notifications" },
  { key: "workHistory", text: "Work History" },
  { key: "cogniteDocuments", text: "Cognite Documents" },
  { key: "exit", text: "Exit" }
];

export interface ActionDialogHandlers {
  onNewNotification: (equipment: EquipmentItem) => void;
  onOpenNotifications: (equipment: EquipmentItem) => void;
  onWorkHistory: (equipment: EquipmentItem) => void;
  onEquipmentDetails: (equipment: EquipmentItem) => void;
  onFlocDetails: (equipment: EquipmentItem) => void;
  onCogniteDocuments?: (equipment: EquipmentItem) => void;
}

export const useActionDialogState = () => {
  const [selectedEquipment, setSelectedEquipment] = React.useState<EquipmentItem | null>(null);
  const [selectedAction, setSelectedAction] = React.useState<string>("");
  const [showActionDialog, setShowActionDialog] = React.useState(false);

  const openActionDialog = React.useCallback((equipment: EquipmentItem) => {
    setSelectedEquipment(equipment);
    setSelectedAction("");
    setShowActionDialog(true);
  }, []);

  const closeActionDialog = React.useCallback(() => {
    setShowActionDialog(false);
  }, []);

  return {
    selectedEquipment,
    selectedAction,
    showActionDialog,
    setSelectedAction,
    openActionDialog,
    closeActionDialog
  };
};

export const executeActionDialogSelection = (
  actionKey: string,
  selectedEquipment: EquipmentItem,
  handlers: ActionDialogHandlers
): boolean => {
  if (!ACTION_KEYS.has(actionKey as ActionDialogKey)) {
    return false;
  }

  switch (actionKey as ActionDialogKey) {
    case "equipmentDetails":
      handlers.onEquipmentDetails(selectedEquipment);
      return true;
    case "newNotification":
      handlers.onNewNotification(selectedEquipment);
      return true;
    case "flocDetails":
      handlers.onFlocDetails(selectedEquipment);
      return true;
    case "openNotifications":
      handlers.onOpenNotifications(selectedEquipment);
      return true;
    case "workHistory":
      handlers.onWorkHistory(selectedEquipment);
      return true;
    case "cogniteDocuments":
      if (handlers.onCogniteDocuments) {
        handlers.onCogniteDocuments(selectedEquipment);
      }
      return true;
    case "exit":
      return true;
    default:
      return false;
  }
};

interface ActionDialogProps {
  hidden: boolean;
  selectedEquipment: EquipmentItem | null;
  selectedAction: string;
  onSelectedActionChange: (actionKey: string) => void;
  onDismiss: () => void;
  onExecuteAction: (actionKey: string) => void;
}

export const ActionDialog = ({
  hidden,
  selectedEquipment,
  selectedAction,
  onSelectedActionChange,
  onDismiss,
  onExecuteAction
}: ActionDialogProps) => {
  return (
    <Dialog
      hidden={hidden}
      onDismiss={onDismiss}
      dialogContentProps={{
        type: DialogType.normal,
        className: "action-dialog-content",
        title:
          selectedEquipment?.functionalLocationName ||
          selectedEquipment?.sortField ||
          selectedEquipment?.equipmentNumber ||
          "Equipment Action"
      }}
    >
        
      {/*
      <div className="dialog-equipment-description">
        {selectedEquipment?.description}
      </div>
      */}
        
      <ChoiceGroup
        options={actionDialogOptions}
        selectedKey={selectedAction}
        onChange={(_event, option) => {
          const actionKey = String(option?.key || "");
          if (!actionKey) {
            return;
          }

          onSelectedActionChange(actionKey);
          onExecuteAction(actionKey);
        }}
      />
    </Dialog>
  );
};