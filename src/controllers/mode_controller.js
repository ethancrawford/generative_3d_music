import { Controller } from "@hotwired/stimulus";
import { MODES } from "../state_store";

export default class extends Controller {
  static targets = [ "userButton", "generativeButton" ]
  static values = { current: { type: Number, default: MODES.USER } }

  connect() {
    this.eventBus = window.app.eventBus;
    this.stateStore = window.app.stateStore;

    // Listen for mode changes from app
    this.eventBus.subscribe('ui:mode:changed', (mode) => {
      this.currentValue = mode;
    });
  }

  selectUser() {
    this.currentValue = MODES.USER;
    this.stateStore.set("mode", MODES.USER);
    this.eventBus.emit("ui:mode:select", MODES.USER);
  }

  selectGenerative() {
    this.currentValue = MODES.GENERATIVE;
    this.stateStore.set("mode", MODES.GENERATIVE);
    this.eventBus.emit("ui:mode:select", MODES.GENERATIVE);
  }

  currentValueChanged() {
    this.updateButtons();
  }

  updateButtons() {
    this.userButtonTarget.classList.toggle('active', this.currentValue === MODES.USER);
    this.generativeButtonTarget.classList.toggle('active', this.currentValue === MODES.GENERATIVE);
  }
}
