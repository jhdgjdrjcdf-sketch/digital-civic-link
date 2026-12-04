import { useEffect, useRef } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import type { AvatarConfig } from "./avatar-types";

interface Avatar3DViewerProps {
  config: AvatarConfig;
  modelUrl?: string | null;
  compact?: boolean;
}

function material(color: string, roughness = 0.86) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness: 0 });
}

function addMesh(parent: THREE.Group, geometry: THREE.BufferGeometry, color: string, position: [number, number, number], scale?: [number, number, number]) {
  const mesh = new THREE.Mesh(geometry, material(color));
  mesh.position.set(...position);
  if (scale) mesh.scale.set(...scale);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function createProceduralAvatar(config: AvatarConfig) {
  const root = new THREE.Group();
  const skin = config.skinTone;
  const hair = config.hairColor;
  const outfit = config.outfitColor;
  const white = "#f4f2ed";
  const dark = "#25272a";

  // Legs and shoes
  addMesh(root, new THREE.CapsuleGeometry(0.105, 0.72, 4, 8), dark, [-0.14, 0.58, 0]);
  addMesh(root, new THREE.CapsuleGeometry(0.105, 0.72, 4, 8), dark, [0.14, 0.58, 0]);
  addMesh(root, new THREE.BoxGeometry(0.23, 0.12, 0.38), "#151719", [-0.14, 0.12, 0.08]);
  addMesh(root, new THREE.BoxGeometry(0.23, 0.12, 0.38), "#151719", [0.14, 0.12, 0.08]);

  // Torso and neck
  addMesh(root, new THREE.CapsuleGeometry(0.29, 0.48, 5, 12), outfit, [0, 1.65, 0]);
  addMesh(root, new THREE.CylinderGeometry(0.075, 0.085, 0.18, 12), skin, [0, 2.04, 0]);

  // Shirt front, collar and tie for formal/academic outfits
  if (config.outfit !== "casual") {
    addMesh(root, new THREE.BoxGeometry(0.17, 0.54, 0.035), white, [0, 1.68, 0.265]);
    addMesh(root, new THREE.ConeGeometry(0.055, 0.34, 4), "#25272a", [0, 1.62, 0.31]);
    addMesh(root, new THREE.BoxGeometry(0.11, 0.08, 0.035), white, [-0.09, 1.96, 0.26], [1, 1, 0.7]);
    addMesh(root, new THREE.BoxGeometry(0.11, 0.08, 0.035), white, [0.09, 1.96, 0.26], [1, 1, 0.7]);
  }

  // Arms and hands
  const sleeveColor = config.outfit === "casual" ? outfit : outfit;
  addMesh(root, new THREE.CapsuleGeometry(0.085, 0.52, 4, 8), sleeveColor, [-0.39, 1.68, 0], [1, 1, 1]);
  addMesh(root, new THREE.CapsuleGeometry(0.085, 0.52, 4, 8), sleeveColor, [0.39, 1.68, 0], [1, 1, 1]);
  addMesh(root, new THREE.SphereGeometry(0.085, 12, 10), skin, [-0.39, 1.34, 0.01]);
  addMesh(root, new THREE.SphereGeometry(0.085, 12, 10), skin, [0.39, 1.34, 0.01]);

  // Head, ears, eyes and brows
  addMesh(root, new THREE.SphereGeometry(0.32, 24, 20), skin, [0, 2.35, 0]);
  addMesh(root, new THREE.SphereGeometry(0.075, 12, 10), skin, [-0.315, 2.34, 0]);
  addMesh(root, new THREE.SphereGeometry(0.075, 12, 10), skin, [0.315, 2.34, 0]);
  addMesh(root, new THREE.SphereGeometry(0.073, 16, 12), "#ffffff", [-0.12, 2.39, 0.279], [1, 1.08, 0.5]);
  addMesh(root, new THREE.SphereGeometry(0.073, 16, 12), "#ffffff", [0.12, 2.39, 0.279], [1, 1.08, 0.5]);
  addMesh(root, new THREE.SphereGeometry(0.037, 14, 12), "#30231f", [-0.12, 2.39, 0.315]);
  addMesh(root, new THREE.SphereGeometry(0.037, 14, 12), "#30231f", [0.12, 2.39, 0.315]);
  addMesh(root, new THREE.BoxGeometry(0.12, 0.025, 0.025), hair, [-0.12, 2.49, 0.29], [1, 1, 1]);
  addMesh(root, new THREE.BoxGeometry(0.12, 0.025, 0.025), hair, [0.12, 2.49, 0.29], [1, 1, 1]);
  addMesh(root, new THREE.SphereGeometry(0.035, 10, 8), skin, [0, 2.31, 0.31], [0.8, 1.2, 0.7]);
  addMesh(root, new THREE.TorusGeometry(0.065, 0.008, 6, 18, Math.PI), "#985e53", [0, 2.24, 0.29]);

  // Hair cap and hairstyle-specific volume
  addMesh(root, new THREE.SphereGeometry(0.335, 22, 16, 0, Math.PI * 2, 0, Math.PI * 0.58), hair, [0, 2.48, -0.005]);
  if (config.hairstyle === "curly") {
    for (let i = 0; i < 9; i++) {
      const angle = (i / 9) * Math.PI * 2;
      addMesh(root, new THREE.SphereGeometry(0.105, 12, 10), hair, [Math.cos(angle) * 0.22, 2.58 + (i % 2) * 0.035, Math.sin(angle) * 0.19]);
    }
    addMesh(root, new THREE.SphereGeometry(0.15, 14, 12), hair, [0.02, 2.68, 0.08], [1.2, 0.75, 1]);
  } else if (config.hairstyle === "long") {
    addMesh(root, new THREE.CapsuleGeometry(0.105, 0.5, 4, 8), hair, [-0.27, 2.22, -0.04]);
    addMesh(root, new THREE.CapsuleGeometry(0.105, 0.5, 4, 8), hair, [0.27, 2.22, -0.04]);
  } else if (config.hairstyle === "straight") {
    addMesh(root, new THREE.SphereGeometry(0.34, 18, 12, 0, Math.PI, 0, Math.PI * 0.45), hair, [0, 2.55, 0.03], [1, 0.7, 1]);
  } else {
    addMesh(root, new THREE.SphereGeometry(0.32, 18, 12, 0, Math.PI, 0, Math.PI * 0.35), hair, [0, 2.54, 0.02], [1, 0.5, 1]);
  }

  if (config.gender === "female") {
    addMesh(root, new THREE.SphereGeometry(0.09, 12, 10), hair, [-0.31, 2.4, -0.01]);
    addMesh(root, new THREE.SphereGeometry(0.09, 12, 10), hair, [0.31, 2.4, -0.01]);
  }

  // Neutral studio base
  const ground = new THREE.Mesh(new THREE.CircleGeometry(0.72, 40), new THREE.MeshStandardMaterial({ color: "#e5e8e4", roughness: 1 }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = 0.015;
  ground.receiveShadow = true;
  root.add(ground);
  return root;
}

export function Avatar3DViewer({ config, modelUrl, compact = false }: Avatar3DViewerProps) {
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    let disposed = false;
    let frameId = 0;
    let currentModel: THREE.Object3D | null = null;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#e9ece8");

    const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 40);
    camera.position.set(0, 2.05, 5.8);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: "low-power" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setSize(host.clientWidth || 320, host.clientHeight || 440);
    host.replaceChildren(renderer.domElement);

    scene.add(new THREE.HemisphereLight(0xffffff, 0x87958b, 2.0));
    const keyLight = new THREE.DirectionalLight(0xffffff, 2.0);
    keyLight.position.set(3, 5, 4);
    keyLight.castShadow = true;
    scene.add(keyLight);
    const fillLight = new THREE.DirectionalLight(0xffffff, 0.7);
    fillLight.position.set(-3, 2, -2);
    scene.add(fillLight);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 1.45, 0);
    controls.enableDamping = true;
    controls.enablePan = false;
    controls.minDistance = 4.2;
    controls.maxDistance = 8;
    controls.maxPolarAngle = Math.PI * 0.53;
    controls.update();

    const addCurrentModel = (model: THREE.Object3D) => {
      if (disposed) return;
      currentModel = model;
      model.position.y = 0;
      scene.add(model);
    };

    if (modelUrl) {
      new GLTFLoader().load(
        modelUrl,
        (gltf) => {
          if (disposed) {
            gltf.scene.traverse((object) => {
              if (object instanceof THREE.Mesh) {
                object.geometry.dispose();
                const materials = Array.isArray(object.material) ? object.material : [object.material];
                materials.forEach((entry) => entry.dispose());
              }
            });
            return;
          }
          addCurrentModel(gltf.scene);
        },
        undefined,
        () => {
          if (!disposed) addCurrentModel(createProceduralAvatar(config));
        },
      );
    } else {
      addCurrentModel(createProceduralAvatar(config));
    }

    const resizeObserver = new ResizeObserver(() => {
      if (!host.clientWidth || !host.clientHeight) return;
      camera.aspect = host.clientWidth / host.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(host.clientWidth, host.clientHeight, false);
    });
    resizeObserver.observe(host);

    const animate = () => {
      if (disposed) return;
      frameId = window.requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
    };
    frameId = window.requestAnimationFrame(animate);

    return () => {
      disposed = true;
      window.cancelAnimationFrame(frameId);
      resizeObserver.disconnect();
      controls.dispose();
      if (currentModel) {
        currentModel.traverse((object) => {
          if (object instanceof THREE.Mesh) {
            object.geometry.dispose();
            const materials = Array.isArray(object.material) ? object.material : [object.material];
            materials.forEach((entry) => {
              if ("map" in entry && entry.map instanceof THREE.Texture) entry.map.dispose();
              entry.dispose();
            });
          }
        });
        scene.remove(currentModel);
      }
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [config.gender, config.hairstyle, config.outfit, config.hairColor, config.skinTone, config.outfitColor, modelUrl]);

  return <div ref={hostRef} className={compact ? "dcl-avatar-viewer dcl-avatar-viewer--compact" : "dcl-avatar-viewer"} aria-label="معاينة الشخصية ثلاثية الأبعاد" />;
}
