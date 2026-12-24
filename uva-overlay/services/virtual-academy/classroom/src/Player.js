import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

function makeNameSprite(label) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = 'rgba(8, 24, 48, 0.86)';
  ctx.roundRect(8, 8, 496, 112, 28);
  ctx.fill();
  ctx.font = 'bold 42px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(String(label || 'Student').slice(0, 30), 256, 64);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false }));
  sprite.scale.set(1.45, 0.36, 1);
  sprite.position.y = 1.85;
  return sprite;
}

function makeFallback(color = 0x15b8d2) {
  const group = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.48, 5, 10), new THREE.MeshStandardMaterial({ color, roughness: 0.72 }));
  body.position.y = 0.88;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 16, 12), new THREE.MeshStandardMaterial({ color: 0xf1d2bd, roughness: 0.7 }));
  head.position.y = 1.34;
  group.add(body, head);
  return group;
}

export function createPlayer(scene, { id, name, color = 0x15b8d2, position = { x: 0, y: 0, z: 0 } } = {}) {
  const mesh = makeFallback(color);
  mesh.position.set(position.x, 0, position.z);
  mesh.add(makeNameSprite(name));
  scene.add(mesh);
  return { id, name, mesh, targetPosition: new THREE.Vector3(position.x, 0, position.z), targetYaw: 0, state: 'idle' };
}

export async function tryLoadCharacterModel(url) {
  if (!url) return null;
  const loader = new GLTFLoader();
  const gltf = await loader.loadAsync(url);
  const model = gltf.scene;
  model.traverse((child) => {
    if (!child.isMesh) return;
    child.castShadow = false;
    child.frustumCulled = true;
  });
  return { model, animations: gltf.animations ?? [] };
}

export function updateRemotePlayer(remote, state) {
  if (!remote || !state?.position) return;
  remote.targetPosition.set(state.position.x, 0, state.position.z);
  remote.targetYaw = Number.isFinite(state.yaw) ? state.yaw : remote.targetYaw;
  remote.state = typeof state.state === 'string' ? state.state : remote.state;
}

export function interpolatePlayers(players, dt) {
  const alpha = Math.min(1, dt * 11);
  for (const player of Object.values(players)) {
    player.mesh.position.lerp(player.targetPosition, alpha);
    const delta = ((player.targetYaw - player.mesh.rotation.y + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    player.mesh.rotation.y += delta * alpha;
  }
}

export function disposePlayer(player, scene) {
  if (!player?.mesh) return;
  scene.remove(player.mesh);
  player.mesh.traverse((child) => {
    if (child.geometry) child.geometry.dispose();
    const materials = Array.isArray(child.material) ? child.material : [child.material];
    for (const material of materials) {
      if (!material) continue;
      material.map?.dispose?.();
      material.dispose?.();
    }
  });
}
