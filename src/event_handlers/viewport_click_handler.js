import { Raycaster, Plane, Vector3, Vector2 } from "three";

class ViewportClickHandler {
  constructor(canvas, viewSystem, eventBus) {
    this.canvas = canvas;
    this.viewSystem = viewSystem;
    this.raycaster = new Raycaster();
    this.eventBus = eventBus;

    canvas.addEventListener('click', (event) => this.handleClick(event));
  }

  // TODO: How to disable object placement if the world is not running?
  handleClick(event) {
    const rect = this.canvas.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;

    const clickedViewComponent = this.viewSystem.getViewComponentFromMouseClick(x, y);
    if (clickedViewComponent) {
      const normalizedX = ((x - clickedViewComponent.viewport.x) / clickedViewComponent.viewport.width) * 2 - 1;
      const normalizedY = -((y - clickedViewComponent.viewport.y) / clickedViewComponent.viewport.height) * 2 + 1;
      const projectionData = this.computeProjections(clickedViewComponent, normalizedX, normalizedY);
      this.eventBus.emit("viewport:click", {
        viewComponent: clickedViewComponent,
        screenX: x,
        screenY: y,
        normalizedX,
        normalizedY,
        originalEvent: event,
        ...projectionData
      });
      // this.placeObjectInView(clickedViewComponent, x, y);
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

  placeObjectInView(viewComponent, clickX, clickY) {
    // Convert to normalised coordinates within this specific viewport
    const normalizedX = ((clickX - viewComponent.viewport.x) / viewComponent.viewport.width) * 2 - 1;
    const normalizedY = -((clickY - viewComponent.viewport.y) / viewComponent.viewport.height) * 2 + 1;
    const camera = this.viewSystem.getCameraFromViewComponent(viewComponent);

    this.raycaster.setFromCamera(new Vector2(normalizedX, normalizedY), camera);

    // Place primitive at raycast hit point or fixed distance...
    const direction = this.raycaster.ray.direction.clone();
    const distance = 10;
    // TODO: How to set height to (just above?) floor level?
    const position = camera.position.clone()
                           .add(direction.multiplyScalar(distance));

    // Get the currently selected primitive type
    const selectedPrimitive = window.app?.selectedPrimitive || 'cube';

    // Create object primitive at position
    this.eventBus.emit("objects:single:create", {
      type: selectedPrimitive,
      args: { position, generatedByOSC: false }
    });

    console.log(`Placing ${selectedPrimitive} at position:`, position);
  }
}

export { ViewportClickHandler };
