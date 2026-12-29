// X-Wing engine exhaust: a hot nozzle, a soft-edged plume with shock diamonds, and a halo.
import * as THREE from 'three';

export const EXHAUST_COLORS = {
  red: { edge: 0xff2a10, mid: 0xff7a3a, core: 0xffe9d8 },
  blue: { edge: 0x1f5cff, mid: 0x58b4ff, core: 0xeaf7ff }
};

const VERT = `
varying float vZ; varying float vA; varying vec3 vN; varying vec3 vV; varying vec3 vAxis;
void main() {
  vZ = uv.y; vA = uv.x;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz);
  vAxis = normalize((modelViewMatrix * vec4(0.0, 0.0, 1.0, 0.0)).xyz);
  gl_Position = projectionMatrix * mv;
}`;
const FRAG = `
uniform vec3 uEdge, uMid, uCore; uniform float uTime, uBoost, uInner, uSeed;
varying float vZ; varying float vA; varying vec3 vN; varying vec3 vV; varying vec3 vAxis;
void main() {
  // How centrally the eye looks through the gas, measured across the plume's axis: soft edges from the side AND
  // from the chase camera almost straight behind, where an ordinary facing term would fade the plume away.
  vec3 across = normalize(vV - vAxis * dot(vV, vAxis) + 1e-4);
  float thick = pow(abs(dot(normalize(vN), across)), mix(2.4, 1.6, uInner));
  float t = uTime + uSeed;
  float churn = 0.86 + 0.09 * sin(vZ * 21.0 - t * 34.0) + 0.05 * sin(vZ * 47.0 - t * 61.0 + vA * 12.566);
  float fall = pow(1.0 - vZ, mix(1.9, 1.3, uInner)) * smoothstep(0.0, 0.03, vZ);
  float d = 0.5 + 0.5 * cos(vZ * 6.2832 * 5.0);
  float diamonds = 1.0 + uInner * uBoost * (pow(d, 4.0) * 1.7 - 0.35) * (1.0 - vZ);
  vec3 col = mix(mix(uMid, uCore, uInner), uEdge, smoothstep(0.0, mix(0.55, 1.0, uInner), vZ));
  float a = thick * fall * churn * diamonds * mix(0.62, 1.15, uInner) * mix(0.8, 1.25, uBoost);
  gl_FragColor = vec4(col * a, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

let haloTex = null;
function halo() {
  if (haloTex) return haloTex;
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
  const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [s, a] of [[0, 1], [0.12, 0.62], [0.3, 0.2], [0.6, 0.05], [1, 0]]) g.addColorStop(s, `rgba(255,255,255,${a})`);
  x.fillStyle = g; x.fillRect(0, 0, 128, 128); haloTex = new THREE.CanvasTexture(c); return haloTex;
}

/** Tube of gas: slightly bulging just behind the nozzle, then drawn out to a point. uv.y runs along its length. */
function plume(r, len) {
  const pts = Array.from({ length: 19 }, (_, i) => { const u = i / 18; return new THREE.Vector2(r * (1 + 0.22 * Math.sin(Math.min(1, u * 3.2) * Math.PI)) * Math.pow(1 - u, 0.62) + 0.001, u * len); });
  return new THREE.LatheGeometry(pts, 20).rotateX(Math.PI / 2);
}

/**
 * All the engines of one ship share materials. make(radius) returns one exhaust group (nozzle at z = 0, gas toward +Z);
 * stretch the group along Z for throttle. The glow follows that stretch by itself (cruise 1.24 .. boost 1.95, the
 * game's flame scale), and the gas animates whenever it is drawn.
 */
export function createExhaust(color = 'red') {
  const mats = [0, 1].map((inner) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uEdge: { value: new THREE.Color() }, uMid: { value: new THREE.Color() }, uCore: { value: new THREE.Color() }, uTime: { value: 0 }, uBoost: { value: 0 }, uInner: { value: inner }, uSeed: { value: inner * 1.7 } } }));
  const add = (o) => ({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, ...o });
  const haloM = new THREE.SpriteMaterial(add({ map: halo(), opacity: 0.5 })), hot = new THREE.MeshBasicMaterial(add({ map: halo() }));
  const api = {
    make(r) {
      const g = new THREE.Group(); g.userData.keep = true;
      const outer = new THREE.Mesh(plume(r * 0.95, 2.3), mats[0]);
      outer.onBeforeRender = () => api.update(performance.now() / 1000, THREE.MathUtils.clamp((g.scale.z - 1.24) / 0.71, 0, 1));
      g.add(outer, new THREE.Mesh(plume(r * 0.5, 1.35), mats[1]));
      const face = new THREE.Mesh(new THREE.CircleGeometry(r * 1.5, 24), hot); face.position.z = 0.01; g.add(face);
      const s = new THREE.Sprite(haloM); s.scale.setScalar(r * 6.5); s.position.z = 0.08; g.add(s);
      return g;
    },
    setColor(name) { const c = EXHAUST_COLORS[name]; for (const m of mats) { m.uniforms.uEdge.value.set(c.edge); m.uniforms.uMid.value.set(c.mid); m.uniforms.uCore.value.set(c.core); } haloM.color.set(c.mid); hot.color.set(c.core); },
    update(time, boost) { for (const m of mats) { m.uniforms.uTime.value = time; m.uniforms.uBoost.value = boost; } haloM.opacity = (0.34 + 0.3 * boost) * (0.94 + 0.06 * Math.sin(time * 41)); }
  };
  api.setColor(color);
  return api;
}
