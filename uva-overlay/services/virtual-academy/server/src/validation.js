export const WORLD_LIMIT = 4.2;
export const MAX_MOVE_SPEED = 5.5;
export const MAX_CHAT_LENGTH = 500;

export function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

export function validateMovement(payload, previous = null, now = Date.now()) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return { ok: false, reason: 'invalid_payload' };
  }
  const x = payload.position?.x ?? payload.x;
  const z = payload.position?.z ?? payload.z;
  const { yaw, state = 'idle' } = payload;
  if (![x, z, yaw].every(isFiniteNumber)) return { ok: false, reason: 'non_finite' };
  if (Math.abs(x) > WORLD_LIMIT || Math.abs(z) > WORLD_LIMIT) {
    return { ok: false, reason: 'out_of_bounds' };
  }
  if (!['idle', 'walk', 'run', 'walking', 'running', 'sit', 'wave', 'raise_hand'].includes(state)) {
    return { ok: false, reason: 'invalid_state' };
  }
  if (previous) {
    const elapsed = Math.max(0.05, Math.min((now - previous.at) / 1000, 1));
    const distance = Math.hypot(x - previous.x, z - previous.z);
    if (distance > MAX_MOVE_SPEED * elapsed + 0.12) {
      return { ok: false, reason: 'speed_exceeded' };
    }
  }
  return { ok: true, value: { position: { x, z }, yaw: Math.atan2(Math.sin(yaw), Math.cos(yaw)), state } };
}

export function validateChatMessage(value) {
  if (typeof value !== 'string') return { ok: false, reason: 'invalid_message' };
  const message = value.trim();
  if (!message || message.length > MAX_CHAT_LENGTH || /[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(message)) {
    return { ok: false, reason: 'message_size_or_content' };
  }
  return { ok: true, value: message };
}

export function createRateLimiter({ limit, windowMs }) {
  const buckets = new Map();
  const limiter = (key, now = Date.now()) => {
    const current = buckets.get(key);
    if (!current || now - current.startedAt >= windowMs) {
      buckets.set(key, { startedAt: now, count: 1 });
      return true;
    }
    if (current.count >= limit) return false;
    current.count += 1;
    return true;
  };
  limiter.delete = (key) => buckets.delete(key);
  return limiter;
}
