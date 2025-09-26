import { ShaderMaterial, PlaneGeometry, Mesh, DoubleSide, Group, Vector3 } from "three";

const axisVertexShader = `
  varying vec3 worldPosition;
  varying vec3 vNormal;

  void main() {
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    worldPosition = worldPos.xyz;
    vNormal = normalize(normalMatrix * normal);

    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const axisFragmentShader = `
  uniform vec3 viewPosition;
  uniform vec3 cursorPosition;
  uniform float lineWidth;
  uniform float fadeDistance;
  uniform vec3 axisColor;
  uniform int axisDirection; // 0=X, 1=Y, 2=Z

  varying vec3 worldPosition;
  varying vec3 vNormal;

  void main() {
    // Calculate distance from cursor along the axis
    vec3 toCursor = worldPosition - cursorPosition;

    float axisDistance;
    if (axisDirection == 0) { // X axis
      axisDistance = abs(toCursor.y) + abs(toCursor.z);
    } else if (axisDirection == 1) { // Y axis
      axisDistance = abs(toCursor.x) + abs(toCursor.z);
    } else { // Z axis
      axisDistance = abs(toCursor.x) + abs(toCursor.y);
    }

    // Create line effect
    float lineAlpha = 1.0 - smoothstep(0.0, lineWidth, axisDistance);

    // Fade with distance from cursor
    float distanceFromCursor = length(toCursor);
    float fadeAlpha = 1.0 - smoothstep(fadeDistance * 0.5, fadeDistance, distanceFromCursor);

    // Fade with distance from camera for performance
    float camDistance = length(worldPosition - viewPosition);
    float camFadeAlpha = 1.0 - smoothstep(50.0, 100.0, camDistance);

    float finalAlpha = lineAlpha * fadeAlpha * camFadeAlpha;

    if (finalAlpha < 0.01) discard;

    gl_FragColor = vec4(axisColor, finalAlpha * 0.6);
  }
`;

function createInfiniteAxisGuides() {
  const axisGroup = new Group();

  // Create large planes for each axis
  const planeSize = 200; // Large enough to appear infinite
  const planeGeometry = new PlaneGeometry(planeSize, planeSize);

  // X-axis guide (YZ plane)
  const xAxisMaterial = new ShaderMaterial({
    vertexShader: axisVertexShader,
    fragmentShader: axisFragmentShader,
    uniforms: {
      viewPosition: { value: new Vector3() },
      cursorPosition: { value: new Vector3() },
      lineWidth: { value: 0.5 },
      fadeDistance: { value: 20.0 },
      axisColor: { value: new Vector3(1.0, 0.2, 0.2) }, // Red
      axisDirection: { value: 0 }
    },
    transparent: true,
    side: DoubleSide,
    depthWrite: false
  });

  const xAxisPlane = new Mesh(planeGeometry, xAxisMaterial);
  xAxisPlane.rotation.y = Math.PI / 2; // Rotate to YZ plane
  axisGroup.add(xAxisPlane);

  // Y-axis guide (XZ plane)
  const yAxisMaterial = xAxisMaterial.clone();
  yAxisMaterial.uniforms.axisColor.value = new Vector3(0.2, 1.0, 0.2); // Green
  yAxisMaterial.uniforms.axisDirection.value = 1;

  const yAxisPlane = new Mesh(planeGeometry, yAxisMaterial);
  // Already in XZ plane
  axisGroup.add(yAxisPlane);

  // Z-axis guide (XY plane)
  const zAxisMaterial = xAxisMaterial.clone();
  zAxisMaterial.uniforms.axisColor.value = new Vector3(0.2, 0.2, 1.0); // Blue
  zAxisMaterial.uniforms.axisDirection.value = 2;

  const zAxisPlane = new Mesh(planeGeometry, zAxisMaterial);
  zAxisPlane.rotation.x = Math.PI / 2; // Rotate to XY plane
  axisGroup.add(zAxisPlane);

  axisGroup.userData.isAxisGuides = true;
  axisGroup.visible = false; // Hidden by default

  return axisGroup;
}

export { createInfiniteAxisGuides };
