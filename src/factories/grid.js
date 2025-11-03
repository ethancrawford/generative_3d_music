import { ShaderMaterial, PlaneGeometry, Mesh, DoubleSide } from "three";
import { getConfig } from "../../config/default.js";

// Vertex shader
const vertexShader = `
  varying vec3 worldPosition;

  void main() {
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    worldPosition = worldPos.xyz;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

// Fragment shader
const fragmentShader = `
  varying vec3 worldPosition;

  uniform float gridSize;
  uniform float lineWidth;

  void main() {
    vec2 coord = worldPosition.xz / gridSize;
    vec2 grid = abs(fract(coord - 0.5) - 0.5) / fwidth(coord);
    float line = min(grid.x, grid.y);
    float alpha = 1.0 - min(line, 1.0);

    // Fade out with distance
    float distance = length(worldPosition.xz);
    alpha *= exp(-distance * 0.001);

    gl_FragColor = vec4(0.5, 0.5, 0.5, alpha);
  }
`;

const gridConfig = {
  size: getConfig('rendering.grid.size'),
  lineWidth: getConfig('rendering.grid.lineWidth'),
  planeSize: getConfig('rendering.grid.planeSize'),
};

// Create the infinite grid
const gridMaterial = new ShaderMaterial({
  vertexShader,
  fragmentShader,
  uniforms: {
    gridSize: { value: gridConfig.size },
    lineWidth: { value: gridConfig.lineWidth }
  },
  transparent: true,
  side: DoubleSide
});

// Create a large plane for the grid
const gridGeometry = new PlaneGeometry(gridConfig.planeSize, gridConfig.planeSize);
gridGeometry.rotateX(-Math.PI / 2); // Rotate to be horizontal
const infiniteGrid = new Mesh(gridGeometry, gridMaterial);

export { infiniteGrid };
