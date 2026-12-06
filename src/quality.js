// Graphics presets + auto-detect. Low reproduces the v1 renderer (Lambert, no shadows, no post).
export const PRESETS = {
  low:    { id: 'low',    label: 'Low',    prCap: 1.0,  standard: false, shadows: 0,    bloom: false, ao: false, post: false, facade: false, sky: false, particles: 0.45, trees: 300,  lamps: 0,   dust: false },
  medium: { id: 'medium', label: 'Medium', prCap: 1.25, standard: true,  shadows: 1024, bloom: false, ao: false, post: true,  facade: true,  sky: true,  particles: 0.75, trees: 600,  lamps: 120, dust: true },
  high:   { id: 'high',   label: 'High',   prCap: 1.5,  standard: true,  shadows: 2048, bloom: true,  ao: false, post: true,  facade: true,  sky: true,  particles: 1.0,  trees: 900,  lamps: 220, dust: true },
  ultra:  { id: 'ultra',  label: 'Ultra',  prCap: 2.0,  standard: true,  shadows: 4096, bloom: true,  ao: true,  post: true,  facade: true,  sky: true,  particles: 1.3,  trees: 1400, lamps: 320, dust: true },
};
export const ORDER = ['low', 'medium', 'high', 'ultra'];

export function gpuName(renderer) {
  try {
    const gl = renderer.getContext(); const ext = gl.getExtension('WEBGL_debug_renderer_info');
    return String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
  } catch { return 'unknown'; }
}

// Pick a starting preset from the GPU string and device class. The game also steps down at runtime
// (Auto mode only) if the frame rate stays under 28 fps.
export function detectQuality(renderer) {
  const g = gpuName(renderer);
  const touch = matchMedia('(pointer: coarse)').matches || /Android|iPad|iPhone/i.test(navigator.userAgent);
  if (/swiftshader|llvmpipe|softpipe|software|basic render|mesa offscreen/i.test(g)) return { id: 'low', why: 'software renderer (' + g + ')' };
  if (touch) {
    if (/Adreno \(TM\) (7[3-9]\d|8\d\d)|Apple GPU|Mali-G7[1-9]|Xclipse/i.test(g)) return { id: 'medium', why: 'fast mobile GPU (' + g + ')' };
    return { id: 'low', why: 'mobile GPU (' + g + ')' };
  }
  if (/Intel.*(HD|UHD) Graphics [1-6]\d\d\b/i.test(g)) return { id: 'medium', why: 'older integrated GPU (' + g + ')' };
  if (/RTX|Radeon RX [6-9]|Apple M[2-9] (Pro|Max|Ultra)/i.test(g)) return { id: 'ultra', why: 'discrete/pro GPU (' + g + ')' };
  return { id: 'high', why: 'desktop GPU (' + g + ')' };
}
