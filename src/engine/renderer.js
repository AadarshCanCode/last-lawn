import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { setMaxAnisotropy } from './textures.js';

// Final film look, applied after tone mapping (display space).
const GradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uRes: { value: new THREE.Vector2(1, 1) },
    uGrain: { value: 0.055 },
    uVignette: { value: 0.75 },
    uLetterbox: { value: 0 },
    uAberr: { value: 0.0025 },
    uFade: { value: 1 },
    uSat: { value: 0.86 },
    uFlash: { value: 0 },
  },
  vertexShader: /* glsl */`
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
  `,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse;
    uniform float uTime, uGrain, uVignette, uLetterbox, uAberr, uFade, uSat, uFlash;
    uniform vec2 uRes;
    varying vec2 vUv;
    float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
    void main() {
      vec2 uv = vUv;
      vec2 c = uv - 0.5;
      float d = length(c * vec2(uRes.x / uRes.y, 1.0)) / length(vec2(uRes.x / uRes.y, 1.0) * 0.5);
      vec2 off = c * uAberr * d;
      vec3 col;
      col.r = texture2D(tDiffuse, uv + off).r;
      col.g = texture2D(tDiffuse, uv).g;
      col.b = texture2D(tDiffuse, uv - off).b;
      float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(l), col, uSat);
      // split tone: teal shadows, amber highlights
      vec3 sh = vec3(0.90, 1.0, 1.07);
      vec3 hi = vec3(1.07, 1.0, 0.9);
      col *= mix(sh, hi, smoothstep(0.05, 0.75, l));
      col = (col - 0.5) * 1.05 + 0.5;
      float vig = smoothstep(1.15, 0.35, d);
      col *= mix(1.0, vig, uVignette);
      float g = hash(uv * uRes + fract(uTime * 13.7) * 91.0) - 0.5;
      col += g * uGrain * (1.0 - l * 0.5);
      col = mix(col, vec3(0.55, 0.05, 0.03), uFlash);
      float bar = uLetterbox * 0.5;
      if (uv.y < bar || uv.y > 1.0 - bar) col = vec3(0.0);
      col *= uFade;
      gl_FragColor = vec4(max(col, 0.0), 1.0);
    }
  `,
};

export function createRenderer(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  setMaxAnisotropy(renderer.capabilities.getMaxAnisotropy());

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 1600);
  camera.position.set(0, 30, 14);
  camera.lookAt(0, 0, -6);

  let quality = 'high';
  const size = new THREE.Vector2();
  const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
  const composer = new EffectComposer(renderer, rt);
  const renderPass = new RenderPass(scene, camera);
  composer.addPass(renderPass);

  const gtao = new GTAOPass(scene, camera, 1, 1);
  gtao.output = GTAOPass.OUTPUT.Default;
  gtao.blendIntensity = 0.85;
  gtao.updateGtaoMaterial({ radius: 0.6, distanceExponent: 1.5, thickness: 1.2, scale: 1.0, samples: 12 });
  gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 12 });
  composer.addPass(gtao);

  const bokeh = new BokehPass(scene, camera, { focus: 10, aperture: 0.004, maxblur: 0.012 });
  bokeh.enabled = false;
  composer.addPass(bokeh);

  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.55, 0.6, 0.82);
  composer.addPass(bloom);

  composer.addPass(new OutputPass());
  const grade = new ShaderPass(GradeShader);
  composer.addPass(grade);

  // dynamic resolution: when frames run long for a second, render a little smaller; step back up
  // once there is headroom again. Keeps slower GPUs steady through the wide cinematic shots.
  const dyn = { scale: 1, ema: 16.7, t: 0, good: 0 };
  function adapt(dt) {
    const ms = dt * 1000;
    if (!(ms > 0) || ms > 100) return;           // a hidden tab or a stall says nothing about the GPU
    dyn.ema += (ms - dyn.ema) * 0.06;
    dyn.t += dt;
    if (dyn.t < 1) return;
    dyn.t = 0;
    let next = dyn.scale;
    if (dyn.ema > 21 && dyn.scale > 0.6) { next = Math.max(0.6, dyn.scale * 0.86); dyn.good = 0; }
    else if (dyn.ema < 17.6 && dyn.scale < 1) { if (++dyn.good >= 3) { next = Math.min(1, dyn.scale * 1.1); dyn.good = 0; } }
    else dyn.good = 0;
    if (next !== dyn.scale) { dyn.scale = next; resize(); }
  }

  function resize() {
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    const pr = (quality === 'high' ? Math.min(window.devicePixelRatio, 1.5) : 1) * dyn.scale;
    renderer.setPixelRatio(pr);
    renderer.setSize(w, h, false);
    composer.setPixelRatio(pr);
    composer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.getDrawingBufferSize(size);
    grade.uniforms.uRes.value.copy(size);
  }

  function setQuality(q) {
    quality = q;
    gtao.enabled = q === 'ultra';
    bloom.strength = q === 'high' ? 0.55 : 0.45;
    resize();
  }

  const cine = { letterbox: 0, targetLetterbox: 0 };
  function setCinematic({ letterbox, dof, focus, aperture, maxblur } = {}) {
    if (letterbox !== undefined) cine.targetLetterbox = letterbox;
    if (dof !== undefined) bokeh.enabled = dof && quality === 'high';
    if (focus !== undefined) bokeh.uniforms.focus.value = focus;
    if (aperture !== undefined) bokeh.uniforms.aperture.value = aperture;
    if (maxblur !== undefined) bokeh.uniforms.maxblur.value = maxblur;
  }

  let t = 0;
  function render(dt) {
    t += dt;
    adapt(dt);
    cine.letterbox += (cine.targetLetterbox - cine.letterbox) * Math.min(1, dt * 2.5);
    grade.uniforms.uTime.value = t;
    grade.uniforms.uLetterbox.value = cine.letterbox;
    grade.uniforms.uFlash.value = Math.max(0, grade.uniforms.uFlash.value - dt * 1.8);
    composer.render(dt);
  }

  window.addEventListener('resize', resize);
  setQuality('high');

  return {
    renderer, composer, scene, camera, grade, bokeh, bloom, gtao,
    get quality() { return quality; },
    get resScale() { return dyn.scale; },
    setQuality, setCinematic, render, resize,
    setFade(v) { grade.uniforms.uFade.value = v; },
    flash(v = 0.35) { grade.uniforms.uFlash.value = v; },
  };
}
