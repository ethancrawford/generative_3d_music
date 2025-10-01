import { Controller } from "@hotwired/stimulus";
import { MODES, PRIMITIVES } from "../state_store";

export default class extends Controller {
  static targets = ["button"]
  static values = { selected: { type: Number, default: PRIMITIVES.CUBE } }

  connect() {
    this.eventBus = window.app.eventBus;
    this.stateStore = window.app.stateStore;

    this.eventBus.subscribe("ui:mode:select", (mode) => {
      this.updateForMode(mode);
    });
  }

  select(event) {
    const primitive = event.currentTarget.dataset.primitive;
    this.selectedValue = Number(primitive);
    this.stateStore.set("selectedPrimitive", this.selectedValue)
    this.eventBus.emit("ui:primitive:select", primitive);
  }

  selectedValueChanged(value, previousValue) {
    this.buttonTargets.forEach(btn => {
      const isSelected = btn.dataset.primitive === this.selectedValue.toString();
      btn.classList.toggle("active", isSelected);
    });
  }

  updateForMode(mode) {
    const disabled = mode === MODES.GENERATIVE;
    this.element.style.opacity = disabled ? "0.5" : "1";
    this.element.style.pointerEvents = disabled ? "none" : "auto";
  }
}
