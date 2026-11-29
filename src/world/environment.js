import * as THREE from 'three';

// Last light of dusk. The sun sits low over the highway end of the street.
export const SUN_DIR = new THREE.Vector3(0.93, 0.2, 0.3).normalize();

// Overcast dusk dome: dark slate overhead, a horizon that matches the fog (so far geometry
// melts into it), a low warm glow on the sun side, and a slow drifting cloud deck.
// (A physical sky model at this sun height is a bright cream dome that washes every
// horizon shot out; this is the grim version.)
const skyUniforms = { uTime: { value: 0 } };
function makeSky(scale) {
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: skyUniforms.uTime,
      uSun: { value: SUN_DIR.clone() },
      uZenith: { value: new THREE.Color('#1f2533') },
      uHorizon: { value: new THREE.Color('#6d6870') },
      uGlow: { value: new THREE.Color('#d47d45').multiplyScalar(1.7) },
    },
    vertexShader: /* glsl */`
      varying vec3 vDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vDir = wp.xyz - cameraPosition;
        gl_Position = projectionMatrix * viewMatrix * wp;
        gl_Position.z = gl_Position.w;
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 uSun, uZenith, uHorizon, uGlow;
      uniform float uTime;
      varying vec3 vDir;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
      }
      float fbm(vec2 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++) { s += a * noise(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; } return s; }
      void main() {
        vec3 d = normalize(vDir);
        float h = d.y;
        float sd = max(dot(d, uSun), 0.0);
        vec3 col = mix(uHorizon, uZenith, pow(clamp(h, 0.0, 1.0), 0.5));
        float glow = pow(sd, 5.0) * exp(-max(h, 0.0) * 6.0);
        col += uGlow * (glow + pow(sd, 48.0) * 0.8);
        if (h > -0.02) {
          vec2 uv = d.xz / (h + 0.1) * 1.4 + vec2(uTime * 0.004, uTime * 0.0016);
          float c = fbm(uv);
          float cov = smoothstep(0.36, 0.72, c);
          float fade = smoothstep(0.0, 0.22, h);
          vec3 cloud = mix(uZenith * 0.85 + uHorizon * 0.12, uHorizon * 0.55 + uGlow * 0.45, pow(sd, 3.0) * 0.85 + 0.08);
          col = mix(col, cloud, cov * 0.8 * fade);
          col += uGlow * pow(sd, 7.0) * smoothstep(0.3, 0.55, c) * (1.0 - cov) * 0.6 * fade;   // lit edges
        }
        col = mix(col, uHorizon, smoothstep(0.0, -0.08, h));
        gl_FragColor = vec4(col, 1.0);
      }`,
    side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), mat);
  sky.scale.setScalar(scale);
  sky.renderOrder = -10;
  sky.frustumCulled = false;
  sky.onBeforeRender = (r, sc, cam) => { sky.position.copy(cam.position); sky.updateMatrixWorld(); };
  return sky;
}
export function setSkyTime(t) { skyUniforms.uTime.value = t; }

export function createEnvironment(scene, renderer, quality = 'high') {
  const sky = makeSky(2000);
  sky.material.depthWrite = false;
  scene.add(sky);

  // image-based lighting from the same sky
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  const envSky = makeSky(400);
  envScene.add(envSky);
  const env = pmrem.fromScene(envScene, 0.04, 0.1, 1000);
  scene.environment = env.texture;
  scene.environmentIntensity = 1.15;   // the overcast dome is darker than a clear sky: lift the fill so shadow sides keep detail
  envSky.geometry.dispose();
  envSky.material.dispose();

  scene.fog = new THREE.FogExp2(new THREE.Color('#66636a'), 0.0088);

  const hemi = new THREE.HemisphereLight('#7f90b0', '#3a2e22', 0.8);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight('#ffb27a', 4.4);
  sun.castShadow = true;
  const S = 34;
  Object.assign(sun.shadow.camera, { left: -S, right: S, top: S, bottom: -S, near: 1, far: 260 });
  sun.shadow.mapSize.set(quality === 'high' ? 4096 : 1024, quality === 'high' ? 4096 : 1024);
  sun.shadow.bias = -0.0003;
  sun.shadow.normalBias = 0.035;
  sun.shadow.radius = 3;
  scene.add(sun, sun.target);

  // cool rim from the opposite side so silhouettes read
  const rim = new THREE.DirectionalLight('#5d7bb0', 0.35);
  rim.position.set(-40, 30, -60);
  scene.add(rim);

  const focus = new THREE.Vector3();
  function update(focusPoint) {
    focus.copy(focusPoint);
    // snap to texel grid to stop shadow shimmer
    const texel = (2 * S) / sun.shadow.mapSize.x;
    focus.x = Math.round(focus.x / texel) * texel;
    focus.z = Math.round(focus.z / texel) * texel;
    sun.position.copy(focus).addScaledVector(SUN_DIR, 140);
    sun.target.position.copy(focus);
  }
  update(new THREE.Vector3(0, 0, -5));

  function setQuality(q) {
    const s = q === 'high' ? 4096 : 1024;
    if (sun.shadow.mapSize.x !== s) {
      sun.shadow.mapSize.set(s, s);
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
    }
  }

  return { sky, sun, hemi, rim, update, setQuality };
}
