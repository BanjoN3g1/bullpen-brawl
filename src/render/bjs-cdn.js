// Artifact build: Babylon.js comes from the CDN as a global instead of being bundled.
const B = window.BABYLON;
export const { Engine, Scene, FreeCamera, Vector3, Matrix, Quaternion, Color3, Color4, MeshBuilder, Mesh, VertexData, TransformNode, StandardMaterial, DynamicTexture, HemisphericLight, DirectionalLight, GlowLayer, DefaultRenderingPipeline, ShadowGenerator, FresnelParameters } = B;
export const LoadAssetContainerAsync = B.LoadAssetContainerAsync || ((url, scene) => B.SceneLoader.LoadAssetContainerAsync('', url, scene));
