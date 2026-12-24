import * as THREE from 'three';
import { VRButton } from 'three/addons/webxr/VRButton.js';
import { createSceneManager } from './SceneManager.js';
import { createPlayer, disposePlayer, interpolatePlayers, updateRemotePlayer } from './Player.js';
import { createInputManager } from './InputManager.js';
import { createAdaptiveQuality } from './AdaptiveQuality.js';

export async function mountUniversalClassroom({
  container,
  socket,
  user,
  assetBase = '/academy-assets',
  onInteraction,
  onQualityChange,
  onEngineError,
}) {
  if (!container) throw new Error('A classroom container is required.');
  if (!socket) throw new Error('An authenticated Socket.IO connection is required.');
  let disposed = false;
  let sceneLoaded = false;
  let lastNetworkSend = 0;
  const remotes = new Map();
  const cleanup = [];

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0b1f3a);
  const camera = new THREE.PerspectiveCamera(65, 1, 0.1, 160);
  const cameraRig = new THREE.Group();
  scene.add(cameraRig);
  camera.position.set(0, 2.35, 5.2);
  camera.rotation.x = -0.16;
  cameraRig.add(camera);

  const mobileHint = window.matchMedia?.('(pointer: coarse)').matches || window.innerWidth < 720;
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      antialias: !mobileHint,
      alpha: false,
      powerPreference: 'high-performance',
      failIfMajorPerformanceCaveat: false,
    });
  } catch (error) {
    onEngineError?.('تعذر تشغيل WebGL على هذا الجهاز أو المتصفح. جرّب متصفحاً أحدث أو جهازاً يدعم WebGL.', error);
    throw error;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mobileHint ? 1.5 : 2));
  renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.95;
  renderer.shadowMap.enabled = false;
  // XR support is an optional renderer capability, never a scene startup condition.
  renderer.xr.enabled = true;
  renderer.domElement.className = 'uva-canvas';
  renderer.domElement.setAttribute('aria-label', 'Universal Virtual Academy 3D classroom. Use the on-screen controls or keyboard to move.');
  renderer.domElement.setAttribute('role', 'application');
  renderer.domElement.tabIndex = 0;
  container.appendChild(renderer.domElement);

  scene.add(new THREE.HemisphereLight(0xd9f5ff, 0x172a43, 1.35));
  const keyLight = new THREE.DirectionalLight(0xffffff, 2.2);
  keyLight.position.set(7, 12, 8);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  scene.add(keyLight);

  const manager = createSceneManager({ scene, assetBase });
  const localPlayer = createPlayer(scene, {
    id: user.id,
    name: user.displayName || 'Student',
    color: 0x14b8d4,
    position: { x: 0, y: 0, z: 3.5 },
  });
  localPlayer.mesh.userData.localPlayer = true;

  const interactiveObjects = [];
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const input = createInputManager({
    host: container,
    canvas: renderer.domElement,
    renderer,
    camera,
    cameraRig,
    localPlayer,
    resolveCollision: (oldPosition, newPosition) => manager.resolveCollision(oldPosition, newPosition),
    onInteraction: (event) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(interactiveObjects, true);
      if (hits.length) {
        const target = hits[0].object;
        onInteraction?.(target.userData.interaction || { type: 'object', label: target.name || 'Classroom object' });
      }
    },
  });
  const quality = createAdaptiveQuality(renderer, { onChange: onQualityChange });
  const clock = new THREE.Clock();

  const addRemote = (state) => {
    const remoteId = state?.userId || state?.id;
    if (!remoteId || remoteId === user.id || remotes.has(remoteId)) return;
    const remote = createPlayer(scene, {
      id: remoteId,
      name: state.displayName || 'Student',
      color: state.role === 'instructor' ? 0xd7a72e : 0x4e9fcb,
      position: state.position || { x: 0, y: 0, z: 0 },
    });
    updateRemotePlayer(remote, state);
    remotes.set(remoteId, remote);
  };
  const onSnapshot = (items) => {
    if (!Array.isArray(items)) return;
    for (const item of items) addRemote(item);
  };
  const onJoined = (state) => addRemote(state);
  const onPlayerState = (state) => {
    const remoteId = state?.userId || state?.id;
    if (!remoteId || remoteId === user.id) return;
    if (!remotes.has(remoteId)) addRemote(state);
    updateRemotePlayer(remotes.get(remoteId), state);
  };
  const onLeft = ({ userId, id } = {}) => {
    const leftId = userId || id;
    const remote = remotes.get(leftId);
    if (remote) disposePlayer(remote, scene);
    remotes.delete(leftId);
  };
  socket.on('players:snapshot', onSnapshot);
  socket.on('player:joined', onJoined);
  socket.on('player:state', onPlayerState);
  socket.on('player:left', onLeft);
  cleanup.push(() => socket.off('players:snapshot', onSnapshot));
  cleanup.push(() => socket.off('player:joined', onJoined));
  cleanup.push(() => socket.off('player:state', onPlayerState));
  cleanup.push(() => socket.off('player:left', onLeft));

  const xrControllers = [0, 1].map((index) => renderer.xr.getController(index));
  const controllerCleanups = [];
  for (const controller of xrControllers) {
    scene.add(controller);
    const onSelect = () => {
      raycaster.setFromXRController(controller);
      const hits = raycaster.intersectObjects(interactiveObjects, true);
      if (hits.length) {
        const target = hits[0].object;
        onInteraction?.(target.userData.interaction || { type: 'object', label: target.name || 'Classroom object' });
      }
    };
    controller.addEventListener('select', onSelect);
    controllerCleanups.push(() => controller.removeEventListener('select', onSelect));
  }
  const onXRSessionStart = () => {
    localPlayer.mesh.visible = false;
    camera.position.set(0, 0, 0);
  };
  const onXRSessionEnd = () => {
    localPlayer.mesh.visible = true;
    camera.position.set(0, 2.35, 5.2);
  };
  renderer.xr.addEventListener('sessionstart', onXRSessionStart);
  renderer.xr.addEventListener('sessionend', onXRSessionEnd);
  cleanup.push(() => {
    controllerCleanups.forEach((dispose) => dispose());
    xrControllers.forEach((controller) => scene.remove(controller));
    renderer.xr.removeEventListener('sessionstart', onXRSessionStart);
    renderer.xr.removeEventListener('sessionend', onXRSessionEnd);
  });

  const contextLost = (event) => {
    event.preventDefault();
    onEngineError?.('فُقد اتصال WebGL مؤقتاً. سيحاول المتصفح استعادة المشهد.', event);
  };
  const contextRestored = () => {
    renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight, false);
    onEngineError?.(null);
  };
  renderer.domElement.addEventListener('webglcontextlost', contextLost, false);
  renderer.domElement.addEventListener('webglcontextrestored', contextRestored, false);
  cleanup.push(() => renderer.domElement.removeEventListener('webglcontextlost', contextLost));
  cleanup.push(() => renderer.domElement.removeEventListener('webglcontextrestored', contextRestored));

  const resize = () => {
    if (disposed) return;
    const width = Math.max(1, container.clientWidth || window.innerWidth);
    const height = Math.max(1, container.clientHeight || window.innerHeight);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
  };
  const resizeObserver = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
  resizeObserver?.observe(container);
  window.addEventListener('orientationchange', resize);
  window.addEventListener('resize', resize);
  cleanup.push(() => resizeObserver?.disconnect());
  cleanup.push(() => window.removeEventListener('orientationchange', resize));
  cleanup.push(() => window.removeEventListener('resize', resize));



  try {
    await manager.init();
    scene.traverse((object) => {
      if (object.isMesh && (object.userData.interaction || /screen|display|door|portal/i.test(object.name || ''))) {
        if (!object.userData.interaction) object.userData.interaction = { type: 'classroom-object', label: object.name || 'Classroom object' };
        interactiveObjects.push(object);
      }
    });
    sceneLoaded = true;
  } catch (error) {
    onEngineError?.('تعذر تحميل نموذج القاعة. تحقق من ملفات الأصول أو أعد المحاولة.', error);
    // SceneManager itself creates a 3D fallback if the original GLB is unavailable.
    sceneLoaded = true;
  }

  const xrButtonSlot = document.createElement('div');
  xrButtonSlot.className = 'uva-xr-button-slot';
  container.appendChild(xrButtonSlot);
  cleanup.push(() => xrButtonSlot.remove());
  if (navigator.xr?.isSessionSupported) {
    try {
      if (await navigator.xr.isSessionSupported('immersive-vr')) {
        const button = VRButton.createButton(renderer);
        button.classList.add('uva-vr-button');
        xrButtonSlot.appendChild(button);
      }
    } catch (error) {
      // XR is optional. A failed capability probe does not affect the normal camera.
      console.info('[Universal Academy] WebXR unavailable; continuing in normal 3D mode.', error);
    }
  }

  function renderLoop() {
    if (disposed) return;
    const dt = Math.min(clock.getDelta(), 0.05);
    const now = performance.now();
    if (sceneLoaded) {
      const state = input.update(dt);
      cameraRig.position.set(state.position.x, renderer.xr.isPresenting ? 0 : 0, state.position.z);
      cameraRig.rotation.y = state.yaw;
      localPlayer.state = state.moved ? (state.running ? 'running' : 'walking') : 'idle';
      localPlayer.mesh.rotation.y = state.yaw;
      interpolatePlayers(Object.fromEntries(remotes), dt);
      if (now - lastNetworkSend >= 50 && socket.connected) {
        lastNetworkSend = now;
        socket.emit('player:move', {
          position: { x: localPlayer.mesh.position.x, z: localPlayer.mesh.position.z },
          yaw: localPlayer.mesh.rotation.y,
          state: localPlayer.state,
        });
      }
    }
    quality.update(now);
    renderer.render(scene, camera);
  }
  renderer.setAnimationLoop(renderLoop);

  return {
    renderer,
    scene,
    setView: (mode) => input.setView(mode),
    getView: () => input.getView(),
    getParticipantCount: () => remotes.size + 1,
    setQuality: (level) => quality.setManual(level),
    dispose: async () => {
      if (disposed) return;
      disposed = true;
      renderer.setAnimationLoop(null);
      const activeSession = renderer.xr.getSession();
      if (activeSession) {
        try { await activeSession.end(); } catch { /* already ended */ }
      }
      cleanup.forEach((dispose) => { try { dispose(); } catch { /* best-effort cleanup */ } });
      input.dispose();
      quality.dispose();
      for (const remote of remotes.values()) disposePlayer(remote, scene);
      remotes.clear();
      disposePlayer(localPlayer, scene);
      manager.dispose();
      scene.traverse((object) => {
        if (object.isMesh) {
          object.geometry?.dispose?.();
          const materials = Array.isArray(object.material) ? object.material : [object.material];
          materials.forEach((material) => material?.dispose?.());
        }
      });
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
