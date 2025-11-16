import { PLACEMENT_METHODS } from "./state_store.js";
import { Disposable } from "./utils/disposable.js";

class UserObjectPlacement extends Disposable {
  constructor(stateStore, eventBus) {
    super();

    this.stateStore = stateStore;
    this.eventBus = eventBus;

    this.registerSubscription(
      this.eventBus.subscribe("window:keyup", ({ event }) => {
        if (event.key === "a" && this.stateStore.get("placementMethod") === PLACEMENT_METHODS.CURSOR) {
          this.placeObjectAtCursor();
        }
      })
    );

    this.registerSubscription(
      this.eventBus.subscribe("mouse:click", (clickData) => {
        if (this.stateStore.get("placementMethod") === PLACEMENT_METHODS.PREVIEW) {
          this.placeObjectAtPreview(clickData.worldPosition10);
        }
      })
    );
  }

  placeObjectAtCursor() {
    const cursorPosition = this.stateStore.get("cursorPosition");
    if (!cursorPosition) {
      console.warn("Cannot place object: cursor position not set");
      return;
    }

    this.eventBus.emit("objects:placement:cursor", {
      type: this.stateStore.get("selectedPrimitive"),
      args: { position: cursorPosition }
    })
  }

  placeObjectAtPreview(position) {
    this.eventBus.emit("objects:placement:preview", {
      type: this.stateStore.get("selectedPrimitive"),
      args: { position }
    })
  }

  dispose() {
    // Clear references
    this.stateStore = null;
    this.eventBus = null;

    // Call parent to handle subscriptions cleanup
    super.dispose();
  }
}

export { UserObjectPlacement };
