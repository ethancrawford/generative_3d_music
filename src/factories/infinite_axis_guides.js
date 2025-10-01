import { ShaderMaterial, BufferGeometry, Line, Color, Group, Vector3 } from "three";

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
  uniform vec3 color;
  uniform float opacity;

  void main() {
      gl_FragColor = vec4(color, opacity);
  }
`;

function createAxisLine(direction, color) {
    const points = [];
    const range = 1000;

    if (direction === 'x') {
        points.push(new Vector3(-range, 0, 0));
        points.push(new Vector3(range, 0, 0));
    } else if (direction === 'y') {
        points.push(new Vector3(0, -range, 0));
        points.push(new Vector3(0, range, 0));
    } else if (direction === 'z') {
        points.push(new Vector3(0, 0, -range));
        points.push(new Vector3(0, 0, range));
    }

    const geometry = new BufferGeometry().setFromPoints(points);
    const material = new ShaderMaterial({
        vertexShader: axisVertexShader,
        fragmentShader: axisFragmentShader,
        uniforms: {
            color: { value: new Color(color) },
            opacity: { value: 0.8 }
        },
        transparent: true,
        depthTest: false
    });

    return new Line(geometry, material);
}

function createInfiniteAxisGuides() {
  const axisX = createAxisLine('x', 0xff4444); // Red
  const axisY = createAxisLine('y', 0x44ff44); // Green
  const axisZ = createAxisLine('z', 0x4444ff); // Blue

  const axisGroup = new Group();
  axisGroup.add(axisX);
  axisGroup.add(axisY);
  axisGroup.add(axisZ);

  axisGroup.userData.isAxisGuides = true;
  axisGroup.visible = false; // Hidden by default

  return axisGroup;
}

export { createInfiniteAxisGuides };
