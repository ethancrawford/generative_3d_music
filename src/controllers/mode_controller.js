import { Controller } from "@hotwired/stimulus";
import { MODES } from "../state_store";

export default class extends Controller {
  static targets = [ "musicianButton", "artistButton" ]
  static values = { current: { type: Number, default: MODES.MUSICIAN } }

  connect() {
    this.eventBus = window.app.eventBus;
    this.stateStore = window.app.stateStore;

    // Listen for mode changes from app
    this.eventBus.subscribe('ui:mode:changed', (mode) => {
      this.currentValue = mode;
    });
  }

  selectMusician() {
    this.currentValue = MODES.MUSICIAN;
    this.stateStore.set("mode", MODES.MUSICIAN);
    this.eventBus.emit("ui:mode:select", MODES.MUSICIAN);
  }

  selectArtist() {
    this.currentValue = MODES.ARTIST;
    this.stateStore.set("mode", MODES.ARTIST);
    this.eventBus.emit("ui:mode:select", MODES.ARTIST);
  }

  currentValueChanged() {
    this.updateButtons();
  }

  updateButtons() {
    this.musicianButtonTarget.classList.toggle('active', this.currentValue === MODES.MUSICIAN);
    this.artistButtonTarget.classList.toggle('active', this.currentValue === MODES.ARTIST);
  }
}
