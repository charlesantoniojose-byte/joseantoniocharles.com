// Entry point for the vendored Three.js bundle used by js/drum-viewer.js.
// Export only what the viewer imports, so tree shaking keeps the bundle small.
export {
  WebGLRenderer, Scene, PerspectiveCamera, Group, Mesh, Vector2, Vector3, Plane, Raycaster, Spherical,
  LatheGeometry, CylinderGeometry, SphereGeometry, BoxGeometry, PlaneGeometry,
  MeshStandardMaterial, MeshBasicMaterial, HemisphereLight, DirectionalLight, CanvasTexture,
  PMREMGenerator, BackSide, DoubleSide, ACESFilmicToneMapping, SRGBColorSpace, RepeatWrapping,
} from 'three';
export { OrbitControls } from 'three/addons/controls/OrbitControls.js';
export { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
