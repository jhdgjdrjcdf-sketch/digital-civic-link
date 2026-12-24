import * as THREE from 'three';
import { createMobileInput } from './MobileInput.js';

const clampPitch = (value) => THREE.MathUtils.clamp(value, -0.65, 0.48);

export function createInputManager({ host, canvas, renderer, camera, cameraRig, localPlayer, resolveCollision, onInteraction }) {
  const keys = new Set();
  let yaw = 0;
  let pitch = 0.02;
  let cameraDistance = 5.2;
  let firstPerson = false;
  let snapReady = true;
  const mobile = createMobileInput({ host, canvas, onTap: (event) => onInteraction?.(event) });
  const movement = new THREE.Vector3();
  const forward = new THREE.Vector3();
  const right = new THREE.Vector3();
  const proposed = new THREE.Vector3();
  const direction = new THREE.Vector3();
  const xrCamera = new THREE.PerspectiveCamera();

  const isTyping = (target) => target instanceof HTMLElement && Boolean(target.closest('input,textarea,select,button,[contenteditable="true"]'));
  function onKeyDown(event) {
    if (isTyping(event.target)) return;
    const key = event.key.toLowerCase();
    if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'shift'].includes(key)) {
      keys.add(key);
      if (key.startsWith('arrow')) event.preventDefault();
    }
  }
  function onKeyUp(event) { keys.delete(event.key.toLowerCase()); }
  window.addEventListener('keydown', onKeyDown, { passive: false });
  window.addEventListener('keyup', onKeyUp);

  function setView(mode) {
    firstPerson = mode === 'first-person';
    if (firstPerson) cameraDistance = 0.03;
    else cameraDistance = 5.2;
  }

  function getXRMove() {
    if (!renderer.xr.isPresenting) return null;
    const session = renderer.xr.getSession();
    if (!session) return { x: 0, z: 0, yaw: null };
    let x = 0, z = 0, turn = 0;
    for (const source of session.inputSources) {
      const gamepad = source.gamepad;
      if (!gamepad?.axes) continue;
      const ax = gamepad.axes.length >= 4 ? gamepad.axes[2] : gamepad.axes[0];
      const ay = gamepad.axes.length >= 4 ? gamepad.axes[3] : gamepad.axes[1];
      if (source.handedness === 'left') { x += ax || 0; z += ay || 0; }
      if (source.handedness === 'right') turn = ax || 0;
    }
    if (Math.abs(turn) > 0.72 && snapReady) { yaw += Math.sign(-turn) * Math.PI / 6; snapReady = false; }
    if (Math.abs(turn) < 0.25) snapReady = true;
    return { x, z, yaw: null };
  }

  function update(dt) {
    const look = mobile.consumeLook();
    if (!renderer.xr.isPresenting) {
      yaw -= look.x * 0.0045;
      pitch = clampPitch(pitch - look.y * 0.0036);
      cameraDistance = THREE.MathUtils.clamp(cameraDistance + mobile.consumeZoom(), 2.7, 8.5);
    } else {
      mobile.consumeZoom();
    }

    const touch = mobile.getMovement();
    const xr = getXRMove();
    const x = (keys.has('d') || keys.has('arrowright') ? 1 : 0) - (keys.has('a') || keys.has('arrowleft') ? 1 : 0) + touch.x + (xr?.x || 0);
    const z = (keys.has('s') || keys.has('arrowdown') ? 1 : 0) - (keys.has('w') || keys.has('arrowup') ? 1 : 0) + touch.z + (xr?.z || 0);
    movement.set(x, 0, z);
    if (movement.lengthSq() > 1) movement.normalize();

    if (renderer.xr.isPresenting) {
      const cameraWorld = renderer.xr.getCamera(camera);
      cameraWorld.getWorldDirection(forward);
      forward.y = 0;
      if (forward.lengthSq() > 0.001) forward.normalize();
      right.set(-forward.z, 0, forward.x);
    } else {
      forward.set(-Math.sin(yaw), 0, -Math.cos(yaw));
      right.set(Math.cos(yaw), 0, -Math.sin(yaw));
    }
    direction.set(0, 0, 0).addScaledVector(right, movement.x).addScaledVector(forward, -movement.z);
    if (direction.lengthSq() > 1) direction.normalize();

    const running = mobile.isEnabled && touch.run || keys.has('shift');
    const speed = running ? 4.1 : 2.15;
    const old = localPlayer.mesh.position;
    proposed.copy(old).addScaledVector(direction, speed * dt);
    const resolved = resolveCollision(old, proposed);
    localPlayer.mesh.position.copy(resolved);
    localPlayer.mesh.rotation.y = yaw;

    cameraRig.position.set(resolved.x, 0, resolved.z);
    if (!renderer.xr.isPresenting) {
      cameraRig.rotation.y = yaw;
      camera.position.set(0, firstPerson ? 1.62 : 2.35 + pitch * 0.9, firstPerson ? 0 : cameraDistance);
      camera.rotation.set(pitch, 0, 0);
    }
    return { yaw, running, moved: direction.lengthSq() > 0.001, position: { x: resolved.x, y: 0, z: resolved.z } };
  }

  return {
    update,
    setView,
    getView: () => firstPerson ? 'first-person' : 'third-person',
    dispose() { mobile.dispose(); window.removeEventListener('keydown', onKeyDown); window.removeEventListener('keyup', onKeyUp); keys.clear(); },
  };
}
