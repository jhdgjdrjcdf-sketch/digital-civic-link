import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { ClassroomSceneProps } from './types';

/** Lightweight procedural lecture room. Replace the room shell with an optimized GLB later. */
export function ClassroomScene({ seats, selectedSeatId, onSeatSelect, avatar }: ClassroomSceneProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const callbackRef = useRef(onSeatSelect);
  const selectedRef = useRef(selectedSeatId);
  callbackRef.current = onSeatSelect;
  selectedRef.current = selectedSeatId;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#e8eef3');
    scene.fog = new THREE.Fog('#e8eef3', 18, 42);
    const camera = new THREE.PerspectiveCamera(48, 1, 0.1, 100);
    camera.position.set(9, 8, 12);
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.6));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.domElement.setAttribute('aria-label', 'Interactive 3D classroom. Select a seat from the seat list below.');
    host.appendChild(renderer.domElement);

    const ambient = new THREE.HemisphereLight(0xffffff, 0x9aa8b5, 2.1);
    scene.add(ambient);
    const keyLight = new THREE.DirectionalLight(0xffffff, 2.4);
    keyLight.position.set(-5, 12, 7);
    keyLight.castShadow = true;
    scene.add(keyLight);

    const material = (color: string, roughness = 0.8) => new THREE.MeshStandardMaterial({ color, roughness });
    const floor = new THREE.Mesh(new THREE.BoxGeometry(18, 0.25, 14), material('#cbd5df'));
    floor.position.y = -0.15;
    floor.receiveShadow = true;
    scene.add(floor);
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(18, 5.5, 0.25), material('#dce5ec'));
    backWall.position.set(0, 2.6, -7);
    scene.add(backWall);
    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.25, 5.5, 14), material('#e5ebf0'));
    leftWall.position.set(-9, 2.6, 0);
    scene.add(leftWall);
    const rightWall = new THREE.Mesh(new THREE.BoxGeometry(0.25, 5.5, 14), material('#e5ebf0'));
    rightWall.position.set(9, 2.6, 0);
    scene.add(rightWall);

    const stage = new THREE.Mesh(new THREE.BoxGeometry(8, 0.35, 1.7), material('#176b4d'));
    stage.position.set(0, 0.15, -5.5);
    stage.castShadow = true;
    scene.add(stage);
    const board = new THREE.Mesh(new THREE.BoxGeometry(6.5, 2.1, 0.16), material('#0b1f3a', 0.5));
    board.position.set(0, 2.4, -6.72);
    scene.add(board);
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(5.8, 1.55), new THREE.MeshBasicMaterial({ color: '#dce8ef' }));
    screen.position.set(0, 2.42, -6.62);
    scene.add(screen);

    const seatMeshes = new Map<string, THREE.Mesh>();
    const seatGeometry = new THREE.BoxGeometry(0.85, 0.18, 0.78);
    const seatMaterial = material('#6b8294');
    const legGeometry = new THREE.BoxGeometry(0.08, 0.65, 0.08);
    const legMaterial = material('#34495a');
    for (const seat of seats) {
      const desk = new THREE.Mesh(seatGeometry, seatMaterial.clone());
      desk.position.set(seat.position_x, 1.05, seat.position_z);
      desk.userData['seatId'] = seat.id;
      desk.castShadow = true;
      desk.receiveShadow = true;
      scene.add(desk);
      seatMeshes.set(seat.id, desk);
      for (const dx of [-0.32, 0.32]) for (const dz of [-0.28, 0.28]) {
        const leg = new THREE.Mesh(legGeometry, legMaterial);
        leg.position.set(seat.position_x + dx, 0.62, seat.position_z + dz);
        scene.add(leg);
      }
      const chair = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.12, 0.58), material('#9aafbd'));
      chair.position.set(seat.position_x, 0.55, seat.position_z + 0.7);
      scene.add(chair);
    }

    // Optional saved avatar model; absence never blocks entry to the classroom.
    let avatarRoot: THREE.Object3D | null = null;
    if (avatar?.modelUrl) {
      new GLTFLoader().load(avatar.modelUrl, (gltf) => {
        avatarRoot = gltf.scene;
        avatarRoot.scale.setScalar(0.85);
        avatarRoot.position.set(0, 0, -4.8);
        scene.add(avatarRoot);
      }, undefined, () => {
        // Keep the classroom usable if the avatar asset is unavailable.
      });
    }

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 1.1, -0.5);
    controls.enableDamping = true;
    controls.maxPolarAngle = Math.PI * 0.48;
    controls.minDistance = 7;
    controls.maxDistance = 24;

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const onPointerDown = (event: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hit = raycaster.intersectObjects([...seatMeshes.values()], false)[0];
      const seatId = hit?.object.userData['seatId'] as string | undefined;
      if (seatId) callbackRef.current(seatId);
    };
    renderer.domElement.addEventListener('pointerdown', onPointerDown);

    const resize = () => {
      const width = Math.max(host.clientWidth, 320);
      const height = Math.max(host.clientHeight, 320);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height, false);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(host);
    resize();

    let frame = 0;
    renderer.setAnimationLoop(() => {
      for (const [id, mesh] of seatMeshes) {
        const mat = mesh.material as THREE.MeshStandardMaterial;
        mat.color.set(id === selectedRef.current ? '#e3a72f' : '#6b8294');
      }
      controls.update();
      renderer.render(scene, camera);
      frame++;
      if (frame > 1_000_000) frame = 0;
    });

    return () => {
      renderer.setAnimationLoop(null);
      observer.disconnect();
      controls.dispose();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      if (avatarRoot) avatarRoot.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
        if (Array.isArray(mesh.material)) mesh.material.forEach((m) => m.dispose());
        else if (mesh.material) mesh.material.dispose();
      });
      scene.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
        if (Array.isArray(mesh.material)) mesh.material.forEach((m) => m.dispose());
        else if (mesh.material) mesh.material.dispose();
      });
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [seats, avatar?.modelUrl]);

  return <div ref={hostRef} className="dcl-classroom-scene" />;
}
