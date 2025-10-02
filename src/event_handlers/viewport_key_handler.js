class ViewportKeyHandler {
  constructor(eventBus) {
    this.eventBus = eventBus;

    window.addEventListener('keyup', (event) => this.handleKeyUp(event));
  }

  handleKeyUp(event) {
    this.eventBus.emit("window:keyup", {
      event
    })
  }
}

export { ViewportKeyHandler };
