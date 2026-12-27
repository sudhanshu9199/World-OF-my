import type { WebGLRenderer } from 'three';

const levels = ['Economy', 'Balanced', 'High', 'Ultra'];
const scales = [0.6, 0.8, 1, 1.25];
const shadowIntervals = [4, 2, 1, 1];

// Each vote represents roughly one second. Recovery needs more evidence.
export function qualityController(initial: number) {
  let level = initial, votes = 0;
  return (fps: number) => {
    const direction = fps < [0, 28, 40, 52][level] ? -1 :
      fps > [39, 54, 75, Infinity][level] ? 1 : 0;
    votes = direction && Math.sign(votes) === direction ? votes + direction : direction;
    if (votes <= -2 || votes >= 6) {
      level += direction;
      votes = 0;
    }
    return level;
  };
}

type Citizens = { citizens: unknown[], isPaused(): boolean };

export function createPerformanceMonitor(renderer: WebGLRenderer, ai: Citizens, setWorldDetail: (level: number) => void) {
  const selector = document.querySelector<HTMLSelectElement>('#quality')!;
  const metrics = document.querySelector<HTMLElement>('#metrics')!;
  const panel = document.querySelector<HTMLDetailsElement>('#performance')!;
  const initial = renderer.capabilities.maxTextureSize <= 4096 ||
    navigator.hardwareConcurrency <= 4 || matchMedia('(pointer: coarse)').matches ? 1 : 2;
  let level = initial, adjust = qualityController(initial);
  let ms = 0, frames = 0, longest = 0, shadowFrame = 0;
  const reset = () => {
    ms = frames = longest = 0;
    adjust = qualityController(level);
  };
  function apply(next: number) {
    level = next;
    shadowFrame = 0;
    setWorldDetail(level);
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.25) * scales[level]);
  }
  function choose() {
    apply(selector.selectedIndex ? selector.selectedIndex - 1 : initial);
    reset();
    metrics.textContent = 'Sampling frames…';
    try { localStorage.setItem('nexora.quality', selector.value); } catch {}
  }
  try {
    const saved = localStorage.getItem('nexora.quality');
    if (saved && levels.includes(saved)) selector.value = saved;
  } catch {}
  choose();
  const resize = () => apply(level);
  selector.addEventListener('change', choose);
  window.addEventListener('resize', resize);
  document.addEventListener('visibilitychange', reset);
  renderer.shadowMap.autoUpdate = false;
  return {
    beforeRender() {
      renderer.shadowMap.needsUpdate = shadowFrame++ % shadowIntervals[level] === 0;
    },
    sample(frameMs: number) {
      if (document.hidden || frameMs <= 0) return;
      ms += frameMs;
      frames++;
      longest = Math.max(longest, frameMs);
      if (ms < 1000) return;
      const fps = frames * 1000 / ms;
      if (panel.open) {
        const { render, memory } = renderer.info;
        const heap = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory;
        const canvas = renderer.domElement;
        metrics.textContent = [
          levels[level] + ' · ' + canvas.width + ' × ' + canvas.height,
          fps.toFixed(1) + ' FPS · ' + (ms / frames).toFixed(1) + ' ms avg',
          'Slowest frame   ' + Math.round(longest) + ' ms',
          'Draw calls      ' + render.calls,
          'Triangles       ' + render.triangles.toLocaleString(),
          'Geometries      ' + memory.geometries,
          'Textures        ' + memory.textures,
          'JS heap         ' + (heap ? Math.round(heap.usedJSHeapSize / 1048576) + ' MiB' : 'unavailable'),
          'Active AI       ' + (ai.isPaused() ? 0 : ai.citizens.length)
        ].join('\n');
      }
      if (!selector.selectedIndex) {
        const next = adjust(fps);
        if (next !== level) apply(next);
      }
      ms = frames = longest = 0;
    },
    dispose() {
      selector.removeEventListener('change', choose);
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', reset);
      renderer.shadowMap.autoUpdate = true;
    }
  };
}
