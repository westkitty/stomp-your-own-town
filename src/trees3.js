// v3 3D trees: procedural ez-tree models (MIT, Daniel Greenheck; bark textures CC0 from Poly Haven/TextureCan),
// lazy-loaded only on High/Ultra, simplified, normalised to unit height and drawn as InstancedMesh pairs.
import * as THREE from 'three';

const KINDS = [
  { preset: 'Oak Medium', conifer: false, h: 13 },
  { preset: 'Ash Medium', conifer: false, h: 14 },
  { preset: 'Aspen Medium', conifer: false, h: 15 },
  { preset: 'Pine Medium', conifer: true, h: 16 },
];

export async function makeTreeKinds(onProgress) {
  const { Tree } = await import('@dgreenheck/ez-tree');
  const out = [];
  for (let k = 0; k < KINDS.length; k++) {
    const K = KINDS[k]; const t = new Tree(); t.loadPreset(K.preset);
    const o = t.options; // trim the triangle budget: fewer sections/segments, fewer but larger leaves
    for (const l of Object.keys(o.branch.sections)) o.branch.sections[l] = Math.max(1, Math.round(o.branch.sections[l] * (+l === 0 ? 0.6 : 0.45)));
    for (const l of Object.keys(o.branch.segments)) o.branch.segments[l] = +l === 0 ? Math.max(5, Math.round(o.branch.segments[l] * 0.75)) : 3;
    o.leaves.count = Math.max(3, Math.round(o.leaves.count * 0.6)); o.leaves.size *= 1.5; o.leaves.billboard = 'single';
    if (o.branch.levels > 2) { o.branch.children[2] = Math.max(1, Math.round(o.branch.children[2] * 0.6)); }
    t.generate();
    const bg = t.branchesMesh.geometry, lg = t.leavesMesh.geometry;
    bg.computeBoundingBox(); lg.computeBoundingBox(); const box = bg.boundingBox.clone().union(lg.boundingBox);
    const s = 1 / Math.max(1e-3, box.max.y - Math.min(0, box.min.y));
    bg.scale(s, s, s); lg.scale(s, s, s);
    const bm = t.branchesMesh.material, lm = t.leavesMesh.material;
    const bark = new THREE.MeshStandardMaterial({ map: bm.map, normalMap: bm.normalMap, roughnessMap: bm.roughnessMap, aoMap: bm.aoMap, color: bm.color, roughness: 0.95 });
    const leaf = new THREE.MeshStandardMaterial({ map: lm.map, color: lm.color.clone().multiplyScalar(0.85), side: THREE.DoubleSide, alphaTest: 0.5, roughness: 0.75 });
    // fake translucency: leaves facing away from the sun still pick up a little warm light
    leaf.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * 0.08;'); };
    out.push({ ...K, branches: bg, leaves: lg, bark, leaf, btris: (bg.index ? bg.index.count : bg.attributes.position.count) / 3, ltris: (lg.index ? lg.index.count : lg.attributes.position.count) / 3, tris: (bg.index ? bg.index.count : bg.attributes.position.count) / 3 + (lg.index ? lg.index.count : lg.attributes.position.count) / 3 });
    t.branchesMesh.material.dispose(); t.leavesMesh.material.dispose();
    if (onProgress) onProgress((k + 1) / KINDS.length);
    await new Promise((r) => setTimeout(r, 0));
  }
  return out;
}
