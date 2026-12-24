const PRESETS = {
  low: { pixelRatio: 1, shadows: false, antialias: false, label: 'Mobile Low' },
  medium: { pixelRatio: 1.5, shadows: false, antialias: true, label: 'Mobile Medium' },
  high: { pixelRatio: 2, shadows: true, antialias: true, label: 'Desktop High' },
};

export function createAdaptiveQuality(renderer, { onChange } = {}) {
  const mobileHint = window.matchMedia?.('(pointer: coarse)').matches || window.innerWidth < 720;
  let current = mobileHint ? 'medium' : 'high';
  let manual = false;
  let frames = 0;
  let sampleStart = performance.now();
  let lastChange = sampleStart;

  function apply(level) {
    current = PRESETS[level] ? level : 'medium';
    const preset = PRESETS[current];
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, preset.pixelRatio));
    renderer.shadowMap.enabled = preset.shadows;
    onChange?.({ level: current, ...preset });
  }

  function setManual(level) {
    manual = true;
    apply(level);
  }

  function update(now = performance.now()) {
    frames += 1;
    if (now - sampleStart < 3000) return;
    const fps = frames * 1000 / Math.max(1, now - sampleStart);
    frames = 0;
    sampleStart = now;
    if (manual || now - lastChange < 8000) return;
    if (fps < 23 && current !== 'low') {
      apply('low');
      lastChange = now;
    } else if (fps < 29 && current === 'high') {
      apply('medium');
      lastChange = now;
    } else if (fps > 52 && current === 'low') {
      apply('medium');
      lastChange = now;
    } else if (fps > 56 && current === 'medium') {
      apply('high');
      lastChange = now;
    }
  }

  apply(current);
  return { update, setManual, getLevel: () => current, dispose() {} };
}

export const QUALITY_LEVELS = Object.keys(PRESETS);
