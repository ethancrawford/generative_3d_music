class ViewportKeyHandler {
  constructor(eventBus) {
    this.eventBus = eventBus;

    window.addEventListener('keydown', (event) => this.handleKeyDown(event));
    window.addEventListener('keyup', (event) => this.handleKeyUp(event));
  }

  handleKeyDown(event) {
    this.eventBus.emit("window:keydown", {
      event
    })
  }

  handleKeyUp(event) {
    this.eventBus.emit("window:keyup", {
      event
    })
  }
}

export { ViewportKeyHandler };
