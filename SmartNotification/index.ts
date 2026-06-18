import * as React from "react";
import { createRoot, Root } from "react-dom/client";
import { IInputs, IOutputs } from "./generated/ManifestTypes";
import { App } from "./App";

export class SmartNotification
  implements ComponentFramework.StandardControl<IInputs, IOutputs>
{
  private container!: HTMLDivElement;
  private root!: Root;

  public init(
    context: ComponentFramework.Context<IInputs>,
    notifyOutputChanged: () => void,
    state: ComponentFramework.Dictionary,
    container: HTMLDivElement
  ): void {
    context.mode.trackContainerResize(true);

    this.container = container;
    this.container.style.width = "100%";
    this.container.style.height = "100%";
    this.container.style.overflow = "auto";

    this.root = createRoot(this.container);
  }

  public updateView(context: ComponentFramework.Context<IInputs>): void {
    this.root.render(
      React.createElement(App, {
        context: context,
        dataset: context.parameters.sampleDataSet,
        width: context.mode.allocatedWidth,
        height: context.mode.allocatedHeight,
        enableAnnotations: context.parameters.EnableAnnotations?.raw !== false
      })
    );
  }

  public getOutputs(): IOutputs {
    return {};
  }

  public destroy(): void {
    this.root.unmount();
  }
}