import { TOOLS } from "./state_store";

class UserObjectPlacement {
  constructor(stateStore, eventBus) {
    this.stateStore = stateStore;
    this.eventBus = eventBus;

    this.eventBus.subscribe("window:keyup", ({ event }) => {
      if (event.key === "a" && this.stateStore.get("currentTool") === TOOLS.CURSOR) {
        const cursorPosition = this.stateStore.get("cursorPosition");
        if (!cursorPosition) {
          console.warn("Cannot place object: cursor position not set");
          return;
        }
        this.eventBus.emit("objects:single:create", {
          type: this.stateStore.get("selectedPrimitive"),
          args: {
            position: cursorPosition,
            generatedByOSC: false
          }
        })
      }
    })

    this.eventBus.subscribe("viewport:click", (clickData) => {
      if (this.stateStore.get("currentTool") === TOOLS.OBJECT_PLACEMENT_PREVIEW) {
        this.eventBus.emit("objects:single:create", {
          type: this.stateStore.get("selectedPrimitive"),
          args: { position: clickData.groundPosition, generatedByOSC: false }
        })
      }
    })
  }
}

export { UserObjectPlacement };
