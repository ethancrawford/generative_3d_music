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

    // NEW: Listen for network errors
    this.eventBus.subscribe("network:error", ({ operation, error }) => {
      this.showNetworkError(operation, error);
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

  // NEW: Show network error notification
  showNetworkError(operation, error) {
    console.error(`Network error during ${operation}:`, error);

    // You could display this in the UI
    // For now, just log it - you can enhance this later
    const message = `Failed to ${operation.replace('_', ' ')}: ${error}`;

    // Optional: show a temporary notification
    this.showNotification(message, 'error');
  }

  showNotification(message, type = 'info', duration = 3000) {
    const notification = document.createElement('div');
    notification.className = `notification notification-${type}`;
    notification.textContent = message;
    notification.style.cssText = `
      position: fixed;
      top: 20px;
      right: 20px;
      background: ${type === 'error' ? '#ff4444' : type === 'success' ? '#44ff44' : '#4444ff'};
      color: white;
      padding: 10px 20px;
      border-radius: 4px;
      z-index: 1000;
      opacity: 0;
      transition: opacity 0.3s;
    `;

    document.body.appendChild(notification);

    setTimeout(() => notification.style.opacity = '1', 10);

    setTimeout(() => {
      notification.style.opacity = '0';
      setTimeout(() => notification.remove(), 300);
    }, duration);
  }
}
