import { Raycaster, Plane, Vector3, Vector2 } from "three";
import { getConfig } from "../../config/default.js";
import { Disposable } from "../utils/disposable.js";

class ViewportClickHandler extends Disposable {
  constructor(canvas, viewSystem, eventBus) {
    super();

    this.canvas = canvas;
    this.viewSystem = viewSystem;
    this.raycaster = new Raycaster();
    this.eventBus = eventBus;

    // Track dragging state
    this.isDragging = false;
    this.mouseDown = false;
    this.mouseDownPos = { x: 0, y: 0 };
    this.dragThreshold = getConfig('interaction.mouse.dragThreshold');

    this.setUpEventListeners();
  }

  setUpEventListeners() {
    this.registerEventListener(
      this.canvas,
      'mousedown',
      (event) => this.handleMouseDown(event)
    );

    this.registerEventListener(
      this.canvas,
      'mousemove',
      (event) => this.handleMouseMove(event)
    );

    this.registerEventListener(
      this.canvas,
      'mouseup',
      (event) => this.handleMouseUp(event)
    );

    this.registerEventListener(
      this.canvas,
      'mouseenter',
      (event) => this.handleMouseEnter(event)
    );

    this.registerEventListener(
      this.canvas,
      'mouseleave',
      (event) => this.handleMouseLeave(event)
    );
  }

  handleMouseDown(event) {
    // Only track left mouse button (button 0)
    if (event.button !== 0) return;
    this.isDragging = false;
    this.mouseDown = true;
    this.mouseDownPos = {
      x: event.clientX,
      y: event.clientY
    };

    const rect = this.canvas.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;

    const targetViewComponent = this.viewSystem.getViewComponentFromMousePosition(x, y);
    if (targetViewComponent) {
      const normalizedX = ((x - targetViewComponent.viewport.x) / targetViewComponent.viewport.width) * 2 - 1;
      const normalizedY = -((y - targetViewComponent.viewport.y) / targetViewComponent.viewport.height) * 2 + 1;
      const projectionData = this.computeProjections(targetViewComponent, normalizedX, normalizedY);
      this.eventBus.emit("mouse:down", {
        viewComponent: targetViewComponent,
        screenX: x,
        screenY: y,
        normalizedX,
        normalizedY,
        originalEvent: event,
        ...projectionData
      });
    }
  }

  handleMouseMove(event) {
    // Check if we've moved enough to consider this a drag
    const deltaX = Math.abs(event.clientX - this.mouseDownPos.x);
    const deltaY = Math.abs(event.clientY - this.mouseDownPos.y);

    if (this.mouseDown && !this.isDragging && (deltaX > this.dragThreshold || deltaY > this.dragThreshold)) {
      this.isDragging = true;
    }

    let eventName;
    if (this.isDragging) {
      eventName = "mouse:drag:start";
    } else {
      eventName = "mouse:move";
    }

    // Emit mouse event
    const rect = this.canvas.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    const targetViewComponent = this.viewSystem.getViewComponentFromMousePosition(x, y);

    if (targetViewComponent) {
      const normalizedX = ((x - targetViewComponent.viewport.x) / targetViewComponent.viewport.width) * 2 - 1;
      const normalizedY = -((y - targetViewComponent.viewport.y) / targetViewComponent.viewport.height) * 2 + 1;
      const projectionData = this.computeProjections(targetViewComponent, normalizedX, normalizedY);
      this.eventBus.emit(eventName, {
        viewComponent: targetViewComponent,
        screenX: x,
        screenY: y,
        normalizedX,
        normalizedY,
        originalEvent: event,
        ...projectionData
      });
    }

    if (this.isDragging) {
      this.handleDrag(event);
    }
  }

  handleMouseUp(event) {
    // If we released without dragging, it's a click
    if (!this.isDragging && event.button == 0) {
      this.handleClick(event);
    }

    // Emit drag end event if we were dragging
    if (this.isDragging) {
      const rect = this.canvas.getBoundingClientRect();
      const x = event.clientX - rect.left;
      const y = event.clientY - rect.top;
      const targetViewComponent = this.viewSystem.getViewComponentFromMousePosition(x, y);

      if (targetViewComponent) {
        this.eventBus.emit("mouse:drag:end", {
          viewComponent: targetViewComponent,
          screenX: x,
          screenY: y,
          originalEvent: event
        });
      }
    }

    this.isDragging = false;
    this.mouseDown = false;
  }

  handleClick(event) {
    const rect = this.canvas.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;

    const targetViewComponent = this.viewSystem.getViewComponentFromMousePosition(x, y);
    if (targetViewComponent) {
      const normalizedX = ((x - targetViewComponent.viewport.x) / targetViewComponent.viewport.width) * 2 - 1;
      const normalizedY = -((y - targetViewComponent.viewport.y) / targetViewComponent.viewport.height) * 2 + 1;
      const projectionData = this.computeProjections(targetViewComponent, normalizedX, normalizedY);
      this.eventBus.emit("mouse:click", {
        viewComponent: targetViewComponent,
        screenX: x,
        screenY: y,
        normalizedX,
        normalizedY,
        originalEvent: event,
        ...projectionData
      });
    }
  }

  handleMouseEnter(event) {
    this.eventBus.emit("mouse:enter", {
      originalEvent: event
    });
  }

  handleMouseLeave(event) {
    this.eventBus.emit("mouse:leave", {
      originalEvent: event
    });
  }

  handleDrag(event) {
    const rect = this.canvas.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;

    const targetViewComponent = this.viewSystem.getViewComponentFromMousePosition(x, y);
    if (targetViewComponent) {
      const normalizedX = ((x - targetViewComponent.viewport.x) / targetViewComponent.viewport.width) * 2 - 1;
      const normalizedY = -((y - targetViewComponent.viewport.y) / targetViewComponent.viewport.height) * 2 + 1;
      const projectionData = this.computeProjections(targetViewComponent, normalizedX, normalizedY);
      this.eventBus.emit("mouse:drag", {
        viewComponent: targetViewComponent,
        screenX: x,
        screenY: y,
        normalizedX,
        normalizedY,
        originalEvent: event,
        ...projectionData
      });
    }
  }

  computeProjections(viewComponent, normalizedX, normalizedY) {
    const camera = this.viewSystem.getCameraFromViewComponent(viewComponent);
    this.raycaster.setFromCamera(new Vector2(normalizedX, normalizedY), camera);

    // Common projection distances
    const ray = this.raycaster.ray.clone();
    const direction = ray.direction.clone();

    return {
      ray,
      camera,
      worldPosition10: camera.position.clone().add(direction.clone().multiplyScalar(10)),
      // Ground plane intersection (Y=0)
      groundPosition: this.intersectGroundPlane(ray),

      // Helper function for custom distances
      getWorldPositionAtDistance: (distance) => {
        return camera.position.clone().add(direction.clone().multiplyScalar(distance));
      }
    };
  }

  intersectGroundPlane(ray) {
    const groundPlane = new Plane(new Vector3(0, 1, 0), 0);
    const intersectPoint = new Vector3();
    ray.intersectPlane(groundPlane, intersectPoint);
    return intersectPoint;
  }

  dispose() {
    // Clean up references
    this.raycaster = null;
    this.canvas = null;
    this.viewSystem = null;
    this.eventBus = null;

    // Call parent dispose to clean up event listeners
    super.dispose();
  }
}

export { ViewportClickHandler };
