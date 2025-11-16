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

    this.eventBus.subscribe("osc:status:changed", ({ connected }) => {
      this.oscConnectedValue = connected;
    });

    this.eventBus.subscribe("app:error", ({ error, context }) => {
      this.showError(error, context);
    });

    this.eventBus.subscribe("network:error", ({ operation, error, userMessage }) => {
      if (userMessage) {
        this.showNotification(userMessage, 'error');
      } else {
        this.showNotification(`Network error: ${error}`, 'error');
      }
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

  showError(error, context) {
    console.error('Application error:', error, context);

    // Show user-friendly notification
    let message = error.message || 'An error occurred';

    // Simplify error messages for users
    if (error.name === 'NetworkError') {
      message = 'Connection problem. Please check your network.';
    } else if (error.name === 'ValidationError') {
      message = `Invalid input: ${error.reason}`;
    } else if (error.name === 'SimulationError') {
      message = 'Simulation error occurred';
    }

    this.showNotification(message, 'error', 5000);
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
