import { Controller } from "@hotwired/stimulus"

export default class extends Controller {
  static targets = ["worldStatus", "objectCount", "messageCount", "oscStatus"]
  static values = {
    worldRunning: { type: Boolean, default: false },
    objectCount: Number,
    messageCount: Number,
    oscConnected: Boolean
  }
  initialize() {
    this.stateStore = window.app.stateStore;
  }

  connect() {
    this.eventBus = window.app.eventBus;

    this.eventBus.subscribe("objects:count:changed", (count) => {
      this.objectCountValue = count;
    });

    this.eventBus.subscribe("osc:messages:count:changed", (count) => {
      this.messageCountValue = count;
    });

    this.eventBus.subscribe("osc:status:changed", (connected) => {
      this.oscConnectedValue = connected;
    });
  }

  toggleWorld() {
    this.worldRunningValue = !this.worldRunningValue
  }

  worldStatusTargetConnected() {
    this.worldStatusTarget.checked = this.worldRunningValue;
  }

  worldRunningValueChanged() {
    this.stateStore.set("worldRunning", this.worldRunningValue);
  }

  objectCountValueChanged() {
    if (this.hasObjectCountTarget) {
      this.objectCountTarget.textContent = this.objectCountValue;
    }
  }

  messageCountValueChanged() {
    if (this.hasMessageCountTarget) {
      this.messageCountTarget.textContent = this.messageCountValue;
    }
  }

  oscConnectedValueChanged() {
    if (this.hasOscStatusTarget) {
      this.oscStatusTarget.className = `status-indicator ${this.oscConnectedValue ? "connected": ""}`;
    }
  }
}
