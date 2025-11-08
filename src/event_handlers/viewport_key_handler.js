import { Disposable } from "../utils/disposable.js";

class ViewportKeyHandler extends Disposable {
  constructor(eventBus) {
    super();

    this.eventBus = eventBus;
    this.setUpEventListeners();
  }

  setUpEventListeners() {
    this.registerEventListener(
      window,
      'keydown',
      (event) => this.handleKeyDown(event)
    );

    this.registerEventListener(
      window,
      'keyup',
      (event) => this.handleKeyUp(event)
    );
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

  dispose() {
    this.eventBus = null;
    super.dispose();
  }
}

export { ViewportKeyHandler };
