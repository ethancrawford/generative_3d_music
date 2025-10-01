// cursor_3d.js - Factory for 3D cursor
import { Group, RingGeometry, MeshBasicMaterial, Mesh, BufferGeometry, LineBasicMaterial, Line, Vector3, DoubleSide } from "three";

function createCursor3D() {
  const cursorGroup = new Group();

  // Central ring indicator
  const ringGeometry = new RingGeometry(0.2, 0.3, 16);
  const ringMaterial = new MeshBasicMaterial({
    color: 0x00ff88,
    transparent: true,
    opacity: 0.8,
    side: DoubleSide,
    depthTest: false
  });
  const ring = new Mesh(ringGeometry, ringMaterial);
  cursorGroup.add(ring);

  // Smaller center dot
  const centerGeometry = new RingGeometry(0, 0.05, 8);
  const centerMaterial = new MeshBasicMaterial({
    color: 0x00ff88,
    transparent: true,
    opacity: 1.0,
    depthTest: false
  });
  const center = new Mesh(centerGeometry, centerMaterial);
  cursorGroup.add(center);

  // Cross-hair lines (short local indicators)
  const lineGeometry = new BufferGeometry().setFromPoints([
    new Vector3(-0.5, 0, 0), new Vector3(0.5, 0, 0)
  ]);
  const lineMaterial = new LineBasicMaterial({
    color: 0x00ff88,
    transparent: true,
    opacity: 0.6,
    depthTest: false
  });

  const horizontalLine = new Line(lineGeometry, lineMaterial);
  const verticalLine = new Line(
    new BufferGeometry().setFromPoints([
      new Vector3(0, -0.5, 0), new Vector3(0, 0.5, 0)
    ]),
    lineMaterial
  );

  cursorGroup.add(horizontalLine);
  cursorGroup.add(verticalLine);

  // Make cursor always face camera
  cursorGroup.userData.isCursor = true;

  return cursorGroup;
}

export { createCursor3D };
