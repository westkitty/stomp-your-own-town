// Graphics presets + auto-detect. Low reproduces the v1 renderer (Lambert, no shadows, no post).
// v3 flags: photo (aerial imagery ground/roofs/roads), pbr (ambientCG facade atlas), interior (window interior mapping),
// hdri (Poly Haven sky + IBL), vsm (soft shadows), tone, trees3d (ez-tree), dragon3 (sculpted dragon skin),
// fancyFx (noise-shaded lit smoke/fire, lingering dust), heat (heat haze), dof/grain/lens (Ultra camera effects).
export const PRESETS = {
  low:    { id: 'low',    label: 'Low',    prCap: 1.0,  standard: false, shadows: 0,    bloom: false, ao: false, post: false, facade: false, sky: false, particles: 0.45, trees: 300,  lamps: 0,   dust: false, photo: false, pbr: false, interior: false, hdri: false, vsm: false, tone: 'aces', trees3d: false, dragon3: false, fancyFx: false, heat: false, dof: false, grain: false, lens: false },
  medium: { id: 'medium', label: 'Medium', prCap: 1.25, standard: true,  shadows: 1024, bloom: false, ao: false, post: true,  facade: true,  sky: true,  particles: 0.75, trees: 600,  lamps: 120, dust: true, photo: true, pbr: true, interior: false, hdri: false, vsm: false, tone: 'aces', trees3d: false, dragon3: true, fancyFx: true, heat: false, dof: false, grain: false, lens: false },
  high:   { id: 'high',   label: 'High',   prCap: 1.5,  standard: true,  shadows: 2048, bloom: true,  ao: false, post: true,  facade: true,  sky: true,  particles: 1.0,  trees: 900,  lamps: 220, dust: true, photo: true, pbr: true, interior: true, hdri: true, vsm: true, tone: 'aces', trees3d: true, dragon3: true, fancyFx: true, heat: true, dof: false, grain: false, lens: false },
  ultra:  { id: 'ultra',  label: 'Ultra',  prCap: 2.0,  standard: true,  shadows: 4096, bloom: true,  ao: true,  post: true,  facade: true,  sky: true,  particles: 1.3,  trees: 1400, lamps: 320, dust: true, photo: true, pbr: true, interior: true, hdri: true, vsm: true, tone: 'aces', trees3d: true, dragon3: true, fancyFx: true, heat: true, dof: true, grain: true, lens: true },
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
  if (/swiftshader|llvmpipe|softpipe|software|basic render|mesa offscreen/i.test(g)) return { id: 'low', why: 'software renderer', gpu: g };
  if (touch) {
    if (/Adreno \(TM\) (7[3-9]\d|8\d\d)|Apple GPU|Mali-G7[1-9]|Xclipse/i.test(g)) return { id: 'medium', why: 'fast mobile GPU', gpu: g };
    return { id: 'low', why: 'mobile GPU', gpu: g };
  }
  if (/Intel.*(HD|UHD) Graphics [1-6]\d\d\b/i.test(g)) return { id: 'medium', why: 'older integrated GPU', gpu: g };
  if (/RTX|Radeon RX [6-9]|Apple M[2-9] (Pro|Max|Ultra)/i.test(g)) return { id: 'ultra', why: 'discrete/pro GPU', gpu: g };
  return { id: 'high', why: 'desktop GPU', gpu: g };
}

// Short, bracket-balanced GPU name for UI hints, e.g. "SwiftShader Device (Subzero)".
export function shortGpu(g) {
  let s = String(g || 'unknown').replace(/ANGLE \(|Google, |Vulkan [\d.]+ |\s*\(0x[0-9A-F]+\)|, [A-Za-z]+ driver|Direct3D1\d|vs_\d_\d ps_\d_\d|, D3D1\d/gi, '');
  let out = '', d = 0; for (const ch of s) { if (ch === '(') d++; if (ch === ')') { if (!d) continue; d--; } out += ch; } out += ')'.repeat(d);
  out = out.trim().replace(/,\s*$/, ''); while (/^\(.*\)$/.test(out)) { let k = 0, wraps = true; for (let i = 0; i < out.length; i++) { if (out[i] === '(') k++; else if (out[i] === ')') k--; if (k === 0 && i < out.length - 1) { wraps = false; break; } } if (!wraps) break; out = out.slice(1, -1).trim(); }
  return out.length > 48 ? out.slice(0, 47) + '…' : out;
}
