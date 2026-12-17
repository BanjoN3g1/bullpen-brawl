// Artifact build: Babylon.js comes from the CDN as a global instead of being bundled.
const B = window.BABYLON;
export const { Engine, Scene, FreeCamera, Vector3, Matrix, Color3, Color4, MeshBuilder, Mesh, TransformNode, StandardMaterial, DynamicTexture, HemisphericLight, DirectionalLight, GlowLayer } = B;
