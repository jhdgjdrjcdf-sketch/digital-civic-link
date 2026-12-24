/**
 * Mobile-first pointer controls for Universal Virtual Academy.
 * Pointer input is normalized here; movement/collision remain in engine.js.
 */
export function createMobileInput({ host, canvas, onTap }) {
  const coarse = window.matchMedia?.('(pointer: coarse)').matches || window.innerWidth < 900;
  const state = { x: 0, y: 0, run: false, lookX: 0, lookY: 0, zoom: 0 };
  const activeLookPointers = new Map();
  let joystickPointer = null;
  let previousPinchDistance = 0;
  let tapOrigin = null;
  let destroyed = false;

  const joystick = document.createElement('div');
  const stick = document.createElement('div');
  const runButton = document.createElement('button');
  const lookSurface = document.createElement('div');
  const touchTarget = coarse ? lookSurface : canvas;
  joystick.className = 'uva-joystick';
  stick.className = 'uva-joystick__stick';
  runButton.className = 'uva-run-button';
  lookSurface.className = 'uva-look-surface';
  lookSurface.setAttribute('aria-label', 'Drag to look around; tap to interact');
  lookSurface.setAttribute('role', 'application');
  runButton.type = 'button';
  runButton.textContent = 'Run';
  runButton.setAttribute('aria-label', 'Run');
  joystick.setAttribute('aria-label', 'Movement joystick');
  joystick.setAttribute('role', 'group');
  joystick.append(stick);
  if (coarse) host.append(lookSurface, joystick, runButton);

  const setStick = (dx, dy) => {
    const radius = 42;
    const length = Math.hypot(dx, dy) || 1;
    const factor = Math.min(1, radius / length);
    const x = dx * factor;
    const y = dy * factor;
    state.x = x / radius;
    state.y = y / radius;
    stick.style.transform = `translate(${x}px, ${y}px)`;
  };

  const resetJoystick = () => {
    joystickPointer = null;
    state.x = 0;
    state.y = 0;
    stick.style.transform = 'translate(0px, 0px)';
  };

  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

  function onJoystickDown(event) {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    event.preventDefault();
    joystickPointer = event.pointerId;
    joystick.setPointerCapture?.(event.pointerId);
    const rect = joystick.getBoundingClientRect();
    setStick(event.clientX - (rect.left + rect.width / 2), event.clientY - (rect.top + rect.height / 2));
  }

  function onJoystickMove(event) {
    if (event.pointerId !== joystickPointer) return;
    event.preventDefault();
    const rect = joystick.getBoundingClientRect();
    setStick(event.clientX - (rect.left + rect.width / 2), event.clientY - (rect.top + rect.height / 2));
  }

  function onJoystickUp(event) {
    if (event.pointerId !== joystickPointer) return;
    event.preventDefault();
    resetJoystick();
  }

  function onRunDown(event) {
    event.preventDefault();
    state.run = true;
    runButton.setPointerCapture?.(event.pointerId);
    runButton.classList.add('is-running');
  }

  function onRunUp(event) {
    event.preventDefault();
    state.run = false;
    runButton.classList.remove('is-running');
  }

  function onCanvasDown(event) {
    if (event.pointerType === 'mouse' && event.button !== 0 && event.button !== 2) return;
    if (event.pointerType === 'touch') {
      const rect = canvas.getBoundingClientRect();
      // The left third is reserved for the joystick; the canvas remains tappable elsewhere.
      if (event.clientX < rect.left + rect.width * 0.38) return;
      event.preventDefault();
    }
    event.currentTarget?.setPointerCapture?.(event.pointerId);
    activeLookPointers.set(event.pointerId, { x: event.clientX, y: event.clientY, lastX: event.clientX, lastY: event.clientY, moved: false, type: event.pointerType });
    if (activeLookPointers.size === 1) tapOrigin = { x: event.clientX, y: event.clientY, pointerId: event.pointerId, type: event.pointerType };
    if (activeLookPointers.size === 2) {
      const points = [...activeLookPointers.values()];
      previousPinchDistance = distance(points[0], points[1]);
      tapOrigin = null;
    }
  }

  function onCanvasMove(event) {
    const point = activeLookPointers.get(event.pointerId);
    if (!point) return;
    if (event.pointerType === 'touch') event.preventDefault();
    point.lastX = event.clientX;
    point.lastY = event.clientY;
    const dx = event.clientX - point.x;
    const dy = event.clientY - point.y;
    if (Math.abs(dx) + Math.abs(dy) > 4) point.moved = true;
    point.x = event.clientX;
    point.y = event.clientY;

    if (activeLookPointers.size >= 2 && event.pointerType === 'touch') {
      const points = [...activeLookPointers.values()].slice(0, 2);
      const nextDistance = distance(points[0], points[1]);
      if (previousPinchDistance > 0) state.zoom += (previousPinchDistance - nextDistance) * 0.018;
      previousPinchDistance = nextDistance;
      return;
    }

    // Mouse drag and right-side touch drag rotate the view.
    state.lookX += dx;
    state.lookY += dy;
  }

  function onCanvasUp(event) {
    const point = activeLookPointers.get(event.pointerId);
    if (!point) return;
    activeLookPointers.delete(event.pointerId);
    if (activeLookPointers.size < 2) previousPinchDistance = 0;
    if (tapOrigin && tapOrigin.pointerId === event.pointerId && !point.moved && typeof onTap === 'function') onTap(event);
    tapOrigin = null;
  }

  function onContextMenu(event) { event.preventDefault(); }
  function onWheel(event) {
    if (event.deltaY) state.zoom += event.deltaY * 0.004;
  }
  function onPointerCancel(event) {
    if (event.pointerId === joystickPointer) resetJoystick();
    activeLookPointers.delete(event.pointerId);
    if (activeLookPointers.size < 2) previousPinchDistance = 0;
    tapOrigin = null;
    state.run = false;
    runButton.classList.remove('is-running');
  }

  joystick.addEventListener('pointerdown', onJoystickDown);
  joystick.addEventListener('pointermove', onJoystickMove);
  joystick.addEventListener('pointerup', onJoystickUp);
  joystick.addEventListener('pointercancel', onPointerCancel);
  runButton.addEventListener('pointerdown', onRunDown);
  runButton.addEventListener('pointerup', onRunUp);
  runButton.addEventListener('pointercancel', onRunUp);
  runButton.addEventListener('lostpointercapture', onRunUp);
  touchTarget.addEventListener('pointerdown', onCanvasDown);
  touchTarget.addEventListener('pointermove', onCanvasMove);
  touchTarget.addEventListener('pointerup', onCanvasUp);
  touchTarget.addEventListener('pointercancel', onPointerCancel);
  touchTarget.addEventListener('contextmenu', onContextMenu);
  if (!coarse) canvas.addEventListener('wheel', onWheel, { passive: true });

  return {
    getMovement() { return { x: state.x, z: state.y, run: state.run }; },
    consumeLook() { const result = { x: state.lookX, y: state.lookY }; state.lookX = 0; state.lookY = 0; return result; },
    consumeZoom() { const result = state.zoom; state.zoom = 0; return result; },
    isEnabled: coarse,
    dispose() {
      if (destroyed) return;
      destroyed = true;
      joystick.removeEventListener('pointerdown', onJoystickDown);
      joystick.removeEventListener('pointermove', onJoystickMove);
      joystick.removeEventListener('pointerup', onJoystickUp);
      joystick.removeEventListener('pointercancel', onPointerCancel);
      runButton.removeEventListener('pointerdown', onRunDown);
      runButton.removeEventListener('pointerup', onRunUp);
      runButton.removeEventListener('pointercancel', onRunUp);
      runButton.removeEventListener('lostpointercapture', onRunUp);
      touchTarget.removeEventListener('pointerdown', onCanvasDown);
      touchTarget.removeEventListener('pointermove', onCanvasMove);
      touchTarget.removeEventListener('pointerup', onCanvasUp);
      touchTarget.removeEventListener('pointercancel', onPointerCancel);
      touchTarget.removeEventListener('contextmenu', onContextMenu);
      if (!coarse) canvas.removeEventListener('wheel', onWheel);
      joystick.remove();
      runButton.remove();
      lookSurface.remove();
    },
  };
}
