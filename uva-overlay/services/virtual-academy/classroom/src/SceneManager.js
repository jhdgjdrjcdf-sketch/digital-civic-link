import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';

const tempObject = new THREE.Object3D();

function makeSeatInstances(scene) {
  const seatCount = 6 * 28;
  const cushionGeometry = new THREE.BoxGeometry(0.62, 0.16, 0.55);
  const backGeometry = new THREE.BoxGeometry(0.62, 0.52, 0.12);
  const cushionMaterials = [
    new THREE.MeshStandardMaterial({ color: 0xf6f7f8, roughness: 0.62 }),
    new THREE.MeshStandardMaterial({ color: 0xd9a928, roughness: 0.62 }),
  ];
  const backMaterials = [
    new THREE.MeshStandardMaterial({ color: 0xe9edf2, roughness: 0.7 }),
    new THREE.MeshStandardMaterial({ color: 0xc7941c, roughness: 0.7 }),
  ];
  const cushions = new THREE.InstancedMesh(cushionGeometry, cushionMaterials[0], seatCount);
  const backs = new THREE.InstancedMesh(backGeometry, backMaterials[0], seatCount);
  let index = 0;
  for (let row = 0; row < 6; row += 1) {
    const radius = 5.6 + row * 1.25;
    for (let col = 0; col < 28; col += 1) {
      const angle = (col / 28) * Math.PI * 2;
      const x = Math.sin(angle) * radius;
      const z = Math.cos(angle) * radius;
      const yaw = angle + Math.PI;
      tempObject.position.set(x, 0.72 + row * 0.24, z);
      tempObject.rotation.set(0, yaw, 0);
      tempObject.scale.set(1, 1, 1);
      tempObject.updateMatrix();
      cushions.setMatrixAt(index, tempObject.matrix);
      tempObject.position.set(x, 1.05 + row * 0.24, z - Math.cos(angle) * 0.2);
      tempObject.updateMatrix();
      backs.setMatrixAt(index, tempObject.matrix);
      cushions.setColorAt(index, new THREE.Color((row + col) % 4 === 0 ? 0xd9a928 : 0xf6f7f8));
      backs.setColorAt(index, new THREE.Color((row + col) % 4 === 0 ? 0xc7941c : 0xe9edf2));
      index += 1;
    }
  }
  cushions.instanceMatrix.needsUpdate = true;
  backs.instanceMatrix.needsUpdate = true;
  cushions.castShadow = false;
  backs.castShadow = false;
  cushions.receiveShadow = true;
  backs.receiveShadow = true;
  scene.add(cushions, backs);
  return [cushions, backs];
}

export function createProceduralAuditorium(scene) {
  const objects = [];
  const add = (object) => { scene.add(object); objects.push(object); return object; };
  const navy = new THREE.MeshStandardMaterial({ color: 0x0b1f3a, roughness: 0.8, metalness: 0.16 });
  const pale = new THREE.MeshStandardMaterial({ color: 0xe9eef3, roughness: 0.7 });
  const gold = new THREE.MeshStandardMaterial({ color: 0xd7a72e, metalness: 0.55, roughness: 0.36 });
  const cyan = new THREE.MeshBasicMaterial({ color: 0x24d5f2 });
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x9ed9e7, transparent: true, opacity: 0.12, roughness: 0.08, metalness: 0.06, side: THREE.DoubleSide });

  const ground = add(new THREE.Mesh(new THREE.CylinderGeometry(15.5, 15.5, 0.35, 96), navy));
  ground.position.y = -0.25;
  const centralFloor = add(new THREE.Mesh(new THREE.CylinderGeometry(4.6, 4.6, 0.3, 96), pale));
  centralFloor.position.y = 0.05;
  const stage = add(new THREE.Mesh(new THREE.CylinderGeometry(2.55, 2.75, 0.58, 64), gold));
  stage.position.set(0, 0.42, -1.5);
  const stageTop = add(new THREE.Mesh(new THREE.CylinderGeometry(2.38, 2.38, 0.08, 64), pale));
  stageTop.position.set(0, 0.75, -1.5);

  for (let ring = 0; ring < 4; ring += 1) {
    const tier = add(new THREE.Mesh(new THREE.TorusGeometry(5.2 + ring * 1.8, 0.07, 10, 128), cyan));
    tier.rotation.x = Math.PI / 2;
    tier.position.y = 0.2 + ring * 0.18;
  }
  const ceilingRing = add(new THREE.Mesh(new THREE.TorusGeometry(13.2, 0.09, 12, 160), cyan));
  ceilingRing.rotation.x = Math.PI / 2;
  ceilingRing.position.y = 9.8;

  const wall = add(new THREE.Mesh(new THREE.CylinderGeometry(15.2, 15.2, 8.4, 96, 1, true), glass));
  wall.position.y = 4.2;
  const topBeam = add(new THREE.Mesh(new THREE.TorusGeometry(15.2, 0.14, 10, 128), pale));
  topBeam.rotation.x = Math.PI / 2;
  topBeam.position.y = 8.35;
  const lowerBeam = add(new THREE.Mesh(new THREE.TorusGeometry(15.2, 0.12, 10, 128), gold));
  lowerBeam.rotation.x = Math.PI / 2;
  lowerBeam.position.y = 0.1;

  const screen = add(new THREE.Mesh(new THREE.PlaneGeometry(8.8, 4.8), new THREE.MeshStandardMaterial({ color: 0x091b31, emissive: 0x06172c, roughness: 0.55 })));
  screen.position.set(0, 5.4, -8.4);
  screen.userData.interaction = { type: 'presentation-screen', label: 'Presentation screen' };
  const screenFrame = add(new THREE.Mesh(new THREE.BoxGeometry(9.2, 5.1, 0.16), gold));
  screenFrame.position.set(0, 5.4, -8.52);

  makeSeatInstances(scene).forEach((mesh) => objects.push(mesh));
  const spot = new THREE.SpotLight(0xc9f5ff, 85, 28, Math.PI / 4, 0.55, 1.5);
  spot.position.set(0, 9, -1.5);
  spot.target.position.set(0, 0, -1.5);
  add(spot);
  add(spot.target);
  const fill = new THREE.PointLight(0x23b8e0, 45, 30);
  fill.position.set(0, 6, 7);
  add(fill);
  const ambient = new THREE.HemisphereLight(0xb5eaff, 0x1c2a44, 1.6);
  add(ambient);

  return { objects, bounds: { minX: -14.1, maxX: 14.1, minZ: -14.1, maxZ: 14.1 } };
}

export function createSceneManager({ scene, assetBase = '/academy-assets' }) {
  const loader = new GLTFLoader();
  const draco = new DRACOLoader();
  draco.setDecoderPath(`${assetBase}/draco/`);
  loader.setDRACOLoader(draco);
  let roomRoot = null;
  let environment = null;
  let bounds = { minX: -14, maxX: 14, minZ: -14, maxZ: 14 };
  let fallbackObjects = [];

  async function init() {
    const tasks = await Promise.allSettled([
      loader.loadAsync(`${assetBase}/auditorium/FullClassRoom.glb`),
      new RGBELoader().loadAsync(`${assetBase}/textures/venice_sunset_1k.hdr`),
    ]);

    if (tasks[1].status === 'fulfilled') {
      environment = tasks[1].value;
      environment.mapping = THREE.EquirectangularReflectionMapping;
      scene.environment = environment;
      scene.background = new THREE.Color(0x0b1f3a);
    }

    if (tasks[0].status === 'fulfilled') {
      roomRoot = tasks[0].value.scene;
      roomRoot.traverse((child) => {
        if (!child.isMesh) return;
        child.frustumCulled = true;
        child.castShadow = true;
        child.receiveShadow = true;
        child.geometry.computeVertexNormals();
        const materials = Array.isArray(child.material) ? child.material : [child.material];
        for (const material of materials) if (material) material.side = THREE.DoubleSide;
      });
      scene.add(roomRoot);
      const box = new THREE.Box3().setFromObject(roomRoot);
      if (Number.isFinite(box.min.x) && box.getSize(new THREE.Vector3()).length() > 0.1) {
        bounds = { minX: box.min.x + 0.45, maxX: box.max.x - 0.45, minZ: box.min.z + 0.45, maxZ: box.max.z - 0.45 };
      }
    } else {
      const fallback = createProceduralAuditorium(scene);
      bounds = fallback.bounds;
      fallbackObjects = fallback.objects;
    }

    // A thin ground plane avoids a black void on models whose floor mesh has no material.
    const floor = new THREE.Mesh(new THREE.CircleGeometry(15, 96), new THREE.MeshStandardMaterial({ color: 0x122c4d, roughness: 0.92 }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.46;
    floor.receiveShadow = true;
    scene.add(floor);
    fallbackObjects.push(floor);
    return { usedOriginalModel: tasks[0].status === 'fulfilled', bounds };
  }

  function resolveCollision(oldPosition, proposedPosition, radius = 0.32) {
    const next = proposedPosition.clone();
    next.x = THREE.MathUtils.clamp(next.x, bounds.minX + radius, bounds.maxX - radius);
    next.z = THREE.MathUtils.clamp(next.z, bounds.minZ + radius, bounds.maxZ - radius);
    return next;
  }

  function dispose() {
    draco.dispose();
    if (environment) environment.dispose();
    const roots = [roomRoot, ...fallbackObjects];
    for (const root of roots) {
      if (!root) continue;
      scene.remove(root);
      root.traverse?.((child) => {
        child.geometry?.dispose?.();
        const mats = Array.isArray(child.material) ? child.material : [child.material];
        mats.forEach((material) => material?.dispose?.());
      });
      if (root.geometry) root.geometry.dispose();
      if (root.material) root.material.dispose?.();
    }
  }

  return { init, resolveCollision, dispose, getBounds: () => ({ ...bounds }) };
}
