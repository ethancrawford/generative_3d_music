import { Controller } from "@hotwired/stimulus";
import { PLACEMENT_METHODS, TOOLS } from "../state_store";

export default class extends Controller {
  static targets = [ "selectButton", "cursorButton" ]
  static values = { current: { type: Number, default: TOOLS.SELECT } }

  connect() {
    this.eventBus = window.app.eventBus;
    this.stateStore = window.app.stateStore;
  }

  selectSelect() {
    this.currentValue = TOOLS.SELECT;
    this.stateStore.set("currentTool", TOOLS.SELECT);
    this.stateStore.set("placementMethod", PLACEMENT_METHODS.PREVIEW);
  }

  selectCursor() {
    this.currentValue = TOOLS.CURSOR;
    this.stateStore.set("currentTool", TOOLS.CURSOR);
    this.stateStore.set("placementMethod", PLACEMENT_METHODS.CURSOR);
  }

  currentValueChanged() {
    this.updateButtons();
  }

  updateButtons() {
    this.selectButtonTarget.classList.toggle("active", this.currentValue === TOOLS.SELECT);
    this.cursorButtonTarget.classList.toggle("active", this.currentValue === TOOLS.CURSOR);
  }
}
