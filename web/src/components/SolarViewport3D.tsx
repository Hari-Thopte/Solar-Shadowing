import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { computeSolarPosition, sunDirectionVector } from '../solar/solarMath';
import { Obstacle, PanelArray, SimulationConfig, SolarPosition } from '../types/solar';

export type CameraPreset = 'iso' | 'top' | 'south' | 'sun';

interface SolarViewport3DProps {
  config: SimulationConfig;
  hourLocal: number;
  solar: SolarPosition;
  panels: PanelArray[];
  obstacles: Obstacle[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  showRays?: boolean;
  cameraCommand?: { preset: CameraPreset; seq: number } | null;
  /** Display-only mode for the landing page: slow auto-orbit, no input, page scroll passes through. */
  hero?: boolean;
}

function createPvTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Deep monocrystalline silicon base
    ctx.fillStyle = '#061224';
    ctx.fillRect(0, 0, 512, 512);

    // One 1.0 x 1.7 m module: 6 x 10 cells, so cells come out square when the tile is repeated per module
    const cols = 6;
    const rows = 10;
    const cw = 512 / cols;
    const ch = 512 / rows;

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x = c * cw;
        const y = r * ch;
        const grad = ctx.createLinearGradient(x, y, x + cw, y + ch);
        grad.addColorStop(0, '#0a1f3d');
        grad.addColorStop(0.5, '#0e2c57');
        grad.addColorStop(1, '#07172e');
        ctx.fillStyle = grad;
        ctx.fillRect(x + 3, y + 3, cw - 6, ch - 6);

        // Fine horizontal fingers
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
        ctx.lineWidth = 1;
        for (let f = 1; f < 5; f++) {
          const fy = y + (f / 5) * ch;
          ctx.beginPath();
          ctx.moveTo(x + 4, fy);
          ctx.lineTo(x + cw - 4, fy);
          ctx.stroke();
        }

        // Silver busbars
        ctx.strokeStyle = 'rgba(203, 213, 225, 0.45)';
        ctx.lineWidth = 1.5;
        for (const b of [0.33, 0.67]) {
          ctx.beginPath();
          ctx.moveTo(x + cw * b, y + 3);
          ctx.lineTo(x + cw * b, y + ch - 3);
          ctx.stroke();
        }
      }
    }

    // Silver cell gaps, with a heavier module border
    ctx.strokeStyle = '#7d8ea3';
    ctx.lineWidth = 2;
    for (let c = 0; c <= cols; c++) {
      ctx.beginPath();
      ctx.moveTo(c * cw, 0);
      ctx.lineTo(c * cw, 512);
      ctx.stroke();
    }
    for (let r = 0; r <= rows; r++) {
      ctx.beginPath();
      ctx.moveTo(0, r * ch);
      ctx.lineTo(512, r * ch);
      ctx.stroke();
    }
    ctx.strokeStyle = '#aab6c4';
    ctx.lineWidth = 8;
    ctx.strokeRect(0, 0, 512, 512);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

// One facade bay: plaster wall with a recessed window, repeated per floor/bay.
function createFacadeTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#d9d3c7';
    ctx.fillRect(0, 0, 256, 256);
    // faint plaster mottling
    for (let i = 0; i < 700; i++) {
      ctx.fillStyle = `rgba(${90 + (i % 40)}, ${84 + (i % 30)}, 74, 0.035)`;
      ctx.fillRect((i * 53) % 256, (i * 97) % 256, 3 + (i % 5), 2 + (i % 4));
    }
    // floor slab line
    ctx.fillStyle = '#bdb6a8';
    ctx.fillRect(0, 244, 256, 12);
    // window reveal + glass + frame + sill
    ctx.fillStyle = '#8f897c';
    ctx.fillRect(58, 46, 140, 152);
    const glass = ctx.createLinearGradient(66, 54, 190, 190);
    glass.addColorStop(0, '#9cc3dc');
    glass.addColorStop(0.55, '#3f6f93');
    glass.addColorStop(1, '#27475f');
    ctx.fillStyle = glass;
    ctx.fillRect(66, 54, 124, 136);
    ctx.fillStyle = '#f1efe8';
    ctx.fillRect(126, 54, 4, 136);
    ctx.fillRect(66, 118, 124, 4);
    ctx.fillStyle = '#c9c3b6';
    ctx.fillRect(52, 198, 152, 8);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

function createBrickTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#b9aca0';
    ctx.fillRect(0, 0, 256, 256);
    const bw = 42;
    const bh = 20;
    const palette = ['#9c5a43', '#a8624a', '#8d503b', '#b36d52', '#965540'];
    for (let r = 0; r < 13; r++) {
      const offset = r % 2 === 0 ? 0 : bw / 2;
      for (let c = -1; c < 7; c++) {
        ctx.fillStyle = palette[(r * 7 + c * 3 + 50) % palette.length];
        ctx.fillRect(c * bw + offset + 2, r * (bh + 2) + 1, bw - 3, bh - 1);
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

function createLawnTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#6f9a4f';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 2600; i++) {
      const g = 110 + ((i * 37) % 70);
      ctx.fillStyle = `rgba(${60 + ((i * 11) % 40)}, ${g}, ${50 + ((i * 7) % 30)}, 0.35)`;
      ctx.fillRect((i * 73) % 256, (i * 151) % 256, 2, 3 + (i % 4));
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(60, 60);
  tex.anisotropy = 8;
  return tex;
}

function createPaverTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#b8b2a7';
    ctx.fillRect(0, 0, 256, 256);
    const tones = ['#bfb9ae', '#b8b2a7', '#bcb6ab', '#b3ada2'];
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 4; c++) {
        ctx.fillStyle = tones[(r * 3 + c * 5) % tones.length];
        ctx.fillRect(c * 64 + 2, r * 64 + 2, 60, 60);
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8.5, 7);
  tex.anisotropy = 8;
  return tex;
}

function createSunGlowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 64);
    grad.addColorStop(0, 'rgba(255, 250, 210, 1)');
    grad.addColorStop(0.25, 'rgba(253, 224, 71, 0.7)');
    grad.addColorStop(0.6, 'rgba(251, 146, 60, 0.2)');
    grad.addColorStop(1, 'rgba(251, 146, 60, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
  }
  return new THREE.CanvasTexture(canvas);
}

function createCompassLabel(text: string, color: string): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = color;
    ctx.font = 'bold 64px Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 64, 64);
  }
  const tex = new THREE.CanvasTexture(canvas);
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(2.2, 2.2, 1);
  return sprite;
}

function isPointBlocked(
  origin: [number, number, number],
  dir: [number, number, number],
  obstacles: Obstacle[],
): boolean {
  for (const obs of obstacles) {
    if (obs.kind === 'tree') {
      const r = Math.max(obs.width, obs.depth) * 0.5;
      const dx = origin[0] - obs.x;
      const dz = origin[2] - obs.z;
      const a = dir[0] * dir[0] + dir[2] * dir[2];
      if (a > 1e-6) {
        const b = 2 * (dx * dir[0] + dz * dir[2]);
        const c = dx * dx + dz * dz - r * r;
        const disc = b * b - 4 * a * c;
        if (disc >= 0) {
          const t = (-b - Math.sqrt(disc)) / (2 * a);
          if (t > 0.05) {
            const yHit = origin[1] + t * dir[1];
            if (yHit >= obs.y_base && yHit <= obs.y_base + obs.height) return true;
          }
        }
      }
    } else {
      const hw = obs.width * 0.5;
      const hd = obs.depth * 0.5;
      const bmin = [obs.x - hw, obs.y_base, obs.z - hd];
      const bmax = [obs.x + hw, obs.y_base + obs.height, obs.z + hd];
      let tmin = 0.01;
      let tmax = Infinity;
      let miss = false;
      for (let i = 0; i < 3; i++) {
        if (Math.abs(dir[i]) < 1e-8) {
          if (origin[i] < bmin[i] || origin[i] > bmax[i]) {
            miss = true;
            break;
          }
        } else {
          const inv = 1 / dir[i];
          let t1 = (bmin[i] - origin[i]) * inv;
          let t2 = (bmax[i] - origin[i]) * inv;
          if (t1 > t2) [t1, t2] = [t2, t1];
          tmin = Math.max(tmin, t1);
          tmax = Math.min(tmax, t2);
          if (tmin > tmax) {
            miss = true;
            break;
          }
        }
      }
      if (!miss && tmin > 0.01) return true;
    }
  }
  return false;
}

export const SolarViewport3D: React.FC<SolarViewport3DProps> = ({
  config,
  solar,
  panels,
  obstacles,
  selectedId,
  onSelect,
  showRays = true,
  cameraCommand,
  hero = false,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const sunLightRef = useRef<THREE.DirectionalLight | null>(null);
  const hemiLightRef = useRef<THREE.HemisphereLight | null>(null);
  const sunSphereRef = useRef<THREE.Mesh | null>(null);
  const sunGlowRef = useRef<THREE.Sprite | null>(null);
  const skyUniformsRef = useRef<{
    topColor: { value: THREE.Color };
    bottomColor: { value: THREE.Color };
  } | null>(null);
  const dynamicGroupRef = useRef<THREE.Group | null>(null);
  const sunPathGroupRef = useRef<THREE.Group | null>(null);
  const raysGroupRef = useRef<THREE.Group | null>(null);
  const pvTextureRef = useRef<THREE.CanvasTexture | null>(null);
  const buildingTextureRef = useRef<THREE.CanvasTexture | null>(null);
  const brickTextureRef = useRef<THREE.CanvasTexture | null>(null);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

  // Initialize Three.js scene once
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2('#a9cde2', 0.0075);
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(
      45,
      container.clientWidth / Math.max(1, container.clientHeight),
      0.1,
      400,
    );
    camera.position.set(hero ? -15 : 24, hero ? 22 : 21, hero ? 21 : 22);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    container.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    // Soft studio-style reflections so glass, frames and metal read as real materials
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    scene.environmentIntensity = 0.32;
    pmrem.dispose();

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.maxPolarAngle = Math.PI / 2 - 0.03;
    controls.minDistance = 6;
    controls.maxDistance = 85;
    controls.target.set(0, hero ? 2.4 : 2, 0);
    if (hero) {
      controls.enabled = false;
      controls.autoRotate = true;
      controls.autoRotateSpeed = 0.28;
      renderer.domElement.style.pointerEvents = 'none';
    }
    controlsRef.current = controls;

    // Atmospheric gradient sky dome
    const skyUniforms = {
      topColor: { value: new THREE.Color('#0c4a6e') },
      bottomColor: { value: new THREE.Color('#38bdf8') },
    };
    skyUniformsRef.current = skyUniforms;

    const skyMat = new THREE.ShaderMaterial({
      uniforms: skyUniforms,
      side: THREE.BackSide,
      depthWrite: false,
      vertexShader: `
        varying vec3 vWorldPosition;
        void main() {
          vec4 worldPosition = modelMatrix * vec4(position, 1.0);
          vWorldPosition = worldPosition.xyz;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 topColor;
        uniform vec3 bottomColor;
        varying vec3 vWorldPosition;
        void main() {
          float h = normalize(vWorldPosition).y;
          float t = pow(max(h, 0.0), 0.55);
          gl_FragColor = vec4(mix(bottomColor, topColor, t), 1.0);
        }
      `,
    });
    const skyDome = new THREE.Mesh(new THREE.SphereGeometry(160, 32, 24), skyMat);
    scene.add(skyDome);

    // Lights
    const hemi = new THREE.HemisphereLight('#cfe8f7', '#6d7f55', 0.6);
    scene.add(hemi);
    hemiLightRef.current = hemi;

    const sunLight = new THREE.DirectionalLight('#fff4d6', 2.6);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.width = 2048;
    sunLight.shadow.mapSize.height = 2048;
    sunLight.shadow.camera.near = 2;
    sunLight.shadow.camera.far = 110;
    const d = 24;
    sunLight.shadow.camera.left = -d;
    sunLight.shadow.camera.right = d;
    sunLight.shadow.camera.top = d;
    sunLight.shadow.camera.bottom = -d;
    sunLight.shadow.bias = -0.0004;
    sunLight.shadow.normalBias = 0.02;
    scene.add(sunLight);
    sunLightRef.current = sunLight;

    // Ground terrain + concrete site pad
    const groundGeo = new THREE.CircleGeometry(90, 64);
    const groundMat = new THREE.MeshStandardMaterial({
      map: createLawnTexture(),
      color: '#e9f2df',
      roughness: 0.96,
      metalness: 0,
    });
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);

    // Architectural concrete site pad
    const pad = new THREE.Mesh(
      new THREE.BoxGeometry(34, 0.14, 28),
      new THREE.MeshStandardMaterial({ map: createPaverTexture(), roughness: 0.9, metalness: 0 }),
    );
    pad.position.set(0, -0.06, 0);
    pad.receiveShadow = true;
    scene.add(pad);

    // Kerb around the paved pad
    const kerb = new THREE.Mesh(
      new THREE.BoxGeometry(34.5, 0.2, 28.5),
      new THREE.MeshStandardMaterial({ color: '#8d877b', roughness: 0.9 }),
    );
    kerb.position.set(0, -0.12, 0);
    kerb.receiveShadow = true;
    scene.add(kerb);

    // Subtle compass ring
    const ringGeo = new THREE.RingGeometry(21.5, 21.8, 64);
    const ringMat = new THREE.MeshBasicMaterial({
      color: '#f1f5f9',
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.5,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.02;
    scene.add(ring);

    const compassDirs: Array<[string, number, number, string]> = [
      ['N', 0, -23.5, '#f87171'],
      ['S', 0, 23.5, '#94a3b8'],
      ['E', 23.5, 0, '#94a3b8'],
      ['W', -23.5, 0, '#94a3b8'],
    ];
    for (const [label, cx, cz, color] of compassDirs) {
      const sp = createCompassLabel(label, color);
      sp.position.set(cx, 0.9, cz);
      scene.add(sp);
    }

    // Sun sphere + glow halo
    const sunSphere = new THREE.Mesh(
      new THREE.SphereGeometry(1.0, 24, 24),
      new THREE.MeshBasicMaterial({ color: '#fef08a' }),
    );
    scene.add(sunSphere);
    sunSphereRef.current = sunSphere;

    const sunGlow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: createSunGlowTexture(),
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    sunGlow.scale.set(8, 8, 1);
    scene.add(sunGlow);
    sunGlowRef.current = sunGlow;

    const dynamicGroup = new THREE.Group();
    scene.add(dynamicGroup);
    dynamicGroupRef.current = dynamicGroup;

    const sunPathGroup = new THREE.Group();
    scene.add(sunPathGroup);
    sunPathGroupRef.current = sunPathGroup;

    const raysGroup = new THREE.Group();
    scene.add(raysGroup);
    raysGroupRef.current = raysGroup;

    pvTextureRef.current = createPvTexture();
    buildingTextureRef.current = createFacadeTexture();
    brickTextureRef.current = createBrickTexture();

    // Pointer click selection
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downX = 0;
    let downY = 0;

    const handlePointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
    };

    const handlePointerUp = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 5) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(dynamicGroup.children, true);
      if (hits.length > 0) {
        let obj: THREE.Object3D | null = hits[0].object;
        while (obj && !obj.userData?.entityId) {
          obj = obj.parent;
        }
        onSelectRef.current(obj?.userData?.entityId ?? null);
      } else {
        onSelectRef.current(null);
      }
    };

    renderer.domElement.addEventListener('pointerdown', handlePointerDown);
    renderer.domElement.addEventListener('pointerup', handlePointerUp);

    // Hero: slide the scene toward the right so the headline has clear space on wide screens
    const applyHeroOffset = () => {
      if (!hero) return;
      const w = container.clientWidth;
      const h = Math.max(1, container.clientHeight);
      if (w > 900) camera.setViewOffset(w, h, -w * 0.17, 0, w, h);
      else camera.clearViewOffset();
      camera.zoom = w > 900 ? 1 : 0.62; // portrait screens: pull back so the whole roof fits
      camera.updateProjectionMatrix();
    };
    applyHeroOffset();

    const handleResize = () => {
      if (!container) return;
      camera.aspect = container.clientWidth / Math.max(1, container.clientHeight);
      applyHeroOffset();
      camera.updateProjectionMatrix();
      renderer.setSize(container.clientWidth, container.clientHeight);
    };
    window.addEventListener('resize', handleResize);

    let frameId = 0;
    const animate = () => {
      frameId = requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(frameId);
      window.removeEventListener('resize', handleResize);
      renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
      renderer.domElement.removeEventListener('pointerup', handlePointerUp);
      controls.dispose();
      pvTextureRef.current?.dispose();
      buildingTextureRef.current?.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  // Handle camera preset commands
  useEffect(() => {
    if (!cameraCommand || !cameraRef.current || !controlsRef.current) return;
    const cam = cameraRef.current;
    const ctrl = controlsRef.current;
    const { preset } = cameraCommand;

    if (preset === 'iso') {
      cam.position.set(24, 21, 22);
      ctrl.target.set(0, 2, 0);
    } else if (preset === 'top') {
      cam.position.set(0, 38, 0.01);
      ctrl.target.set(0, 0, 0);
    } else if (preset === 'south') {
      cam.position.set(0, 8, 28);
      ctrl.target.set(0, 3, 0);
    } else if (preset === 'sun') {
      const dir = sunDirectionVector(Math.max(8, solar.elevation_deg), solar.azimuth_deg);
      cam.position.set(dir[0] * 30, dir[1] * 30, dir[2] * 30);
      ctrl.target.set(0, 2.5, 0);
    }
    ctrl.update();
  }, [cameraCommand, solar.azimuth_deg, solar.elevation_deg]);

  // Update sun position, sky dome gradient, and light intensity
  useEffect(() => {
    const scene = sceneRef.current;
    const sunLight = sunLightRef.current;
    const hemi = hemiLightRef.current;
    const sunSphere = sunSphereRef.current;
    const sunGlow = sunGlowRef.current;
    const sky = skyUniformsRef.current;
    if (!scene || !sunLight || !hemi || !sunSphere || !sunGlow || !sky) return;

    const dir = sunDirectionVector(solar.elevation_deg, solar.azimuth_deg);
    sunLight.position.set(dir[0] * 40, dir[1] * 40, dir[2] * 40);
    sunSphere.position.set(dir[0] * 33, dir[1] * 33, dir[2] * 33);
    sunGlow.position.copy(sunSphere.position);

    if (solar.is_daylight) {
      const elNorm = Math.min(1, Math.max(0, solar.elevation_deg / 55));
      sunLight.intensity = 1.3 + elNorm * 2.1;
      sunLight.castShadow = true;
      sunSphere.visible = true;
      sunGlow.visible = true;

      // Golden hour -> crisp daylight sky dome
      const top = new THREE.Color('#1e1b4b').lerp(new THREE.Color('#0369a1'), elNorm);
      const bottom = new THREE.Color('#f97316').lerp(new THREE.Color('#7dd3fc'), Math.pow(elNorm, 0.6));
      sky.topColor.value.copy(top);
      sky.bottomColor.value.copy(bottom);
      if (scene.fog instanceof THREE.FogExp2) {
        scene.fog.color.copy(bottom).lerp(new THREE.Color('#e6eef4'), 0.3);
      }
      sunLight.color.set('#ffedd5').lerp(new THREE.Color('#ffffff'), elNorm);
      hemi.intensity = 0.5 + elNorm * 0.4;
    } else {
      sunLight.intensity = 0;
      sunLight.castShadow = false;
      sunSphere.visible = false;
      sunGlow.visible = false;
      sky.topColor.value.set('#020617');
      sky.bottomColor.value.set('#0f172a');
      if (scene.fog instanceof THREE.FogExp2) {
        scene.fog.color.set('#020617');
      }
      hemi.intensity = 0.22;
    }
  }, [solar]);

  // Update daily sun path arc
  useEffect(() => {
    const group = sunPathGroupRef.current;
    if (!group) return;
    group.clear();

    const pts: THREE.Vector3[] = [];
    for (let h = 4; h <= 21; h += 0.25) {
      const pos = computeSolarPosition(
        config.latitude_deg,
        config.longitude_deg,
        config.date,
        h,
        config.timezone_offset_hours,
      );
      if (pos.elevation_deg > 0) {
        const d = sunDirectionVector(pos.elevation_deg, pos.azimuth_deg);
        pts.push(new THREE.Vector3(d[0] * 33, d[1] * 33, d[2] * 33));
      }
    }

    if (pts.length >= 2) {
      const geo = new THREE.BufferGeometry().setFromPoints(pts);
      const mat = new THREE.LineBasicMaterial({
        color: '#fde047',
        transparent: true,
        opacity: 0.55,
      });
      group.add(new THREE.Line(geo, mat));
    }
  }, [config]);

  // Update 3D sun-ray visualization
  useEffect(() => {
    const group = raysGroupRef.current;
    if (!group) return;
    group.clear();

    if (!showRays || !solar.is_daylight) return;
    const sunDir = sunDirectionVector(solar.elevation_deg, solar.azimuth_deg);
    const deg2rad = Math.PI / 180;

    for (const panel of panels) {
      const t = panel.tilt_deg * deg2rad;
      const a = panel.azimuth_deg * deg2rad;
      const u: [number, number, number] = [Math.cos(a), 0, Math.sin(a)];
      const v: [number, number, number] = [
        -Math.cos(t) * Math.sin(a),
        Math.sin(t),
        Math.cos(t) * Math.cos(a),
      ];
      const n: [number, number, number] = [
        Math.sin(t) * Math.sin(a),
        Math.cos(t),
        -Math.sin(t) * Math.cos(a),
      ];

      for (const rFrac of [-0.3, 0.3]) {
        for (const cFrac of [-0.35, 0, 0.35]) {
          const px = panel.x + u[0] * (cFrac * panel.width) + v[0] * (rFrac * panel.height) + n[0] * 0.06;
          const py = panel.y + u[1] * (cFrac * panel.width) + v[1] * (rFrac * panel.height) + n[1] * 0.06;
          const pz = panel.z + u[2] * (cFrac * panel.width) + v[2] * (rFrac * panel.height) + n[2] * 0.06;

          const blocked = isPointBlocked([px, py, pz], sunDir, obstacles);
          const rayLen = 14;
          const pts = [
            new THREE.Vector3(px, py, pz),
            new THREE.Vector3(px + sunDir[0] * rayLen, py + sunDir[1] * rayLen, pz + sunDir[2] * rayLen),
          ];
          const geo = new THREE.BufferGeometry().setFromPoints(pts);
          const mat = new THREE.LineBasicMaterial({
            color: blocked ? '#f87171' : '#facc15',
            transparent: true,
            opacity: blocked ? 0.45 : 0.35,
          });
          group.add(new THREE.Line(geo, mat));
        }
      }
    }
  }, [panels, obstacles, solar, showRays]);

  // Rebuild panels and obstacles
  useEffect(() => {
    const group = dynamicGroupRef.current;
    const pvTex = pvTextureRef.current;
    const bldgTex = buildingTextureRef.current;
    const brickTex = brickTextureRef.current;
    if (!group || !pvTex || !bldgTex || !brickTex) return;
    // Free GPU memory from the previous build (cloned textures and materials are per-build)
    group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          (m as THREE.MeshStandardMaterial).map?.dispose();
          m.dispose();
        }
      }
    });
    group.clear();

    const deg2rad = Math.PI / 180;
    const SEL = '#facc15';

    // Textured box material per face so windows and bricks keep their real size
    const tiledMaterial = (
      base: THREE.CanvasTexture,
      repeatX: number,
      repeatY: number,
      props: THREE.MeshStandardMaterialParameters,
    ) => {
      const tex = base.clone();
      tex.repeat.set(Math.max(1, repeatX), Math.max(1, repeatY));
      tex.needsUpdate = true;
      return new THREE.MeshStandardMaterial({ ...props, map: tex });
    };

    // Panel geometry helper (same maths the renderer and the simulator share)
    const panelBasis = (panel: PanelArray) => {
      const t = panel.tilt_deg * deg2rad;
      const a = panel.azimuth_deg * deg2rad;
      const u = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
      const v = new THREE.Vector3(-Math.cos(t) * Math.sin(a), Math.sin(t), Math.cos(t) * Math.cos(a));
      const n = new THREE.Vector3(Math.sin(t) * Math.sin(a), Math.cos(t), -Math.sin(t) * Math.cos(a));
      return { u, v, n };
    };

    // A house under raised arrays: sized from the panels, never taller than their lowest edge,
    // so it can never shade them (the simulator does not model it either).
    let roofY = 0;
    const raised = panels.length > 0 && panels.every((p) => p.y > 1.2);
    if (raised) {
      let minX = Infinity;
      let maxX = -Infinity;
      let minZ = Infinity;
      let maxZ = -Infinity;
      let minY = Infinity;
      for (const panel of panels) {
        const { u, v } = panelBasis(panel);
        for (const su of [-0.5, 0.5]) {
          for (const sv of [-0.5, 0.5]) {
            const cx = panel.x + u.x * su * panel.width + v.x * sv * panel.height;
            const cy = panel.y + v.y * sv * panel.height;
            const cz = panel.z + u.z * su * panel.width + v.z * sv * panel.height;
            minX = Math.min(minX, cx);
            maxX = Math.max(maxX, cx);
            minZ = Math.min(minZ, cz);
            maxZ = Math.max(maxZ, cz);
            minY = Math.min(minY, cy);
          }
        }
      }
      roofY = Math.max(1.6, minY - 0.14);
      const hx0 = minX - 1.0;
      const hx1 = maxX + 1.0;
      const hz0 = minZ - 1.4;
      const hz1 = maxZ + 1.4;
      const hw = hx1 - hx0;
      const hd = hz1 - hz0;
      const cx = (hx0 + hx1) / 2;
      const cz = (hz0 + hz1) / 2;
      const plaster = { color: '#ffffff', roughness: 0.88, metalness: 0 } as const;
      const bayX = hw / 3.4;
      const bayZ = hd / 3.4;
      const floors = Math.max(1, roofY / 2.9);
      const side = (rx: number) => tiledMaterial(bldgTex, rx, floors, plaster);
      const plain = new THREE.MeshStandardMaterial({ color: '#cfc9bd', roughness: 0.9 });
      // order: +x, -x, +y, -y, +z, -z
      const house = new THREE.Mesh(new THREE.BoxGeometry(hw, roofY, hd), [
        side(bayZ),
        side(bayZ),
        plain,
        plain,
        side(bayX),
        side(bayX),
      ]);
      house.position.set(cx, roofY / 2, cz);
      house.castShadow = true;
      house.receiveShadow = true;
      group.add(house);

      // Roof slab with a slim overhang (flush with the top, so no extra shading)
      const slab = new THREE.Mesh(
        new THREE.BoxGeometry(hw + 0.5, 0.16, hd + 0.5),
        new THREE.MeshStandardMaterial({ color: '#59616b', roughness: 0.85 }),
      );
      slab.position.set(cx, roofY - 0.04, cz);
      slab.castShadow = true;
      slab.receiveShadow = true;
      group.add(slab);

      // Front door with canopy on the south face
      const door = new THREE.Mesh(
        new THREE.BoxGeometry(1.3, 2.1, 0.12),
        new THREE.MeshStandardMaterial({ color: '#7a3b2e', roughness: 0.6, metalness: 0.1 }),
      );
      door.position.set(cx + hw * 0.18, 1.05, hz1 + 0.04);
      door.castShadow = true;
      group.add(door);
      const step = new THREE.Mesh(
        new THREE.BoxGeometry(2.0, 0.14, 0.7),
        new THREE.MeshStandardMaterial({ color: '#a39d91', roughness: 0.9 }),
      );
      step.position.set(cx + hw * 0.18, 0.07, hz1 + 0.35);
      step.receiveShadow = true;
      group.add(step);

      // Plinth strip so the walls sit on the ground
      const plinth = new THREE.Mesh(
        new THREE.BoxGeometry(hw + 0.1, 0.35, hd + 0.1),
        new THREE.MeshStandardMaterial({ color: '#8d877b', roughness: 0.95 }),
      );
      plinth.position.set(cx, 0.175, cz);
      plinth.receiveShadow = true;
      group.add(plinth);
    }

    // Render solar panel arrays with aluminum racking & clearcoat glass
    for (const panel of panels) {
      const isSelected = panel.id === selectedId;
      const panelGroup = new THREE.Group();
      panelGroup.userData = { entityId: panel.id };

      const { u, v, n } = panelBasis(panel);
      // (u, v, n) is left-handed (u x v = -n), which makes a broken quaternion and drew the boards
      // upright instead of tilted. Mirror the board's local x axis to get a proper rotation.
      const rotMatrix = new THREE.Matrix4().makeBasis(u.clone().negate(), v, n);

      const boardGroup = new THREE.Group();
      boardGroup.position.set(panel.x, panel.y, panel.z);
      boardGroup.quaternion.setFromRotationMatrix(rotMatrix);

      const frameGeo = new THREE.BoxGeometry(panel.width + 0.14, panel.height + 0.14, 0.09);
      const frameMat = new THREE.MeshStandardMaterial({
        color: isSelected ? SEL : '#cfd6de',
        metalness: 0.8,
        roughness: 0.28,
      });
      const frameMesh = new THREE.Mesh(frameGeo, frameMat);
      frameMesh.castShadow = true;
      frameMesh.receiveShadow = true;
      boardGroup.add(frameMesh);

      // Cell texture repeats once per ~1 m module so cells stay a believable size
      const cellTex = pvTex.clone();
      cellTex.wrapS = THREE.RepeatWrapping;
      cellTex.wrapT = THREE.RepeatWrapping;
      cellTex.repeat.set(Math.max(1, Math.round(panel.width / 1.0)), Math.max(1, Math.round(panel.height / 1.7)));
      cellTex.needsUpdate = true;
      const pvGeo = new THREE.PlaneGeometry(panel.width, panel.height);
      const pvMat = new THREE.MeshPhysicalMaterial({
        map: cellTex,
        roughness: 0.32,
        metalness: 0.15,
        clearcoat: 0.45,
        clearcoatRoughness: 0.18,
        envMapIntensity: 0.55,
      });
      const pvMesh = new THREE.Mesh(pvGeo, pvMat);
      pvMesh.position.z = 0.048;
      pvMesh.receiveShadow = true;
      boardGroup.add(pvMesh);

      // Backing rail
      const railGeo = new THREE.BoxGeometry(panel.width * 0.9, 0.12, 0.08);
      const railMat = new THREE.MeshStandardMaterial({ color: '#64748b', metalness: 0.65, roughness: 0.4 });
      const rail = new THREE.Mesh(railGeo, railMat);
      rail.position.z = -0.07;
      rail.castShadow = true;
      boardGroup.add(rail);

      panelGroup.add(boardGroup);

      // Dual mounting stanchions, standing on the roof when there is a house
      const baseY = raised ? roofY : 0;
      if (panel.y - baseY > 0.2) {
        const legH = panel.y - baseY;
        const span = Math.max(0.8, panel.width * 0.34);
        const postMat = new THREE.MeshStandardMaterial({ color: '#9aa5b1', metalness: 0.7, roughness: 0.35 });
        for (const sign of [-1, 1]) {
          const px = panel.x + u.x * span * sign;
          const pz = panel.z + u.z * span * sign;
          const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, legH, 10), postMat);
          post.position.set(px, baseY + legH * 0.5, pz);
          post.castShadow = true;
          post.receiveShadow = true;
          panelGroup.add(post);

          const foot = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.1, 0.45), postMat);
          foot.position.set(px, baseY + 0.05, pz);
          foot.receiveShadow = true;
          panelGroup.add(foot);
        }
      }

      group.add(panelGroup);
    }

    // Render obstacles
    for (const obs of obstacles) {
      const isSelected = obs.id === selectedId;
      const obsGroup = new THREE.Group();
      obsGroup.userData = { entityId: obs.id };

      if (obs.kind === 'tree') {
        const radius = Math.max(obs.width, obs.depth) * 0.5;
        const trunkR = Math.max(0.18, radius * 0.14);
        const trunkH = obs.height * 0.46;
        const barkMat = new THREE.MeshStandardMaterial({
          color: isSelected ? SEL : '#5b3d27',
          roughness: 0.95,
        });

        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(trunkR * 0.62, trunkR * 1.05, trunkH, 12), barkMat);
        trunk.position.set(obs.x, obs.y_base + trunkH * 0.5, obs.z);
        trunk.castShadow = true;
        trunk.receiveShadow = true;
        obsGroup.add(trunk);

        // Root flare
        const flare = new THREE.Mesh(new THREE.CylinderGeometry(trunkR * 1.05, trunkR * 1.6, 0.35, 12), barkMat);
        flare.position.set(obs.x, obs.y_base + 0.17, obs.z);
        flare.castShadow = true;
        obsGroup.add(flare);

        // Two forks reaching into the crown
        for (const dir of [-1, 1]) {
          const branch = new THREE.Mesh(
            new THREE.CylinderGeometry(trunkR * 0.18, trunkR * 0.4, obs.height * 0.3, 8),
            barkMat,
          );
          branch.position.set(obs.x + dir * radius * 0.24, obs.y_base + trunkH * 0.95, obs.z + dir * radius * 0.06);
          branch.rotation.z = -dir * 0.55;
          branch.castShadow = true;
          obsGroup.add(branch);
        }

        // Fuller crown: ring of lobes with varied greens, deterministic from the tree's position
        const canopyCenterY = obs.y_base + obs.height * 0.68;
        const greens = ['#3f7d3a', '#2f6b34', '#4c8b3f', '#27592e', '#5c9a45'];
        const seed = Math.abs(Math.sin(obs.x * 12.9898 + obs.z * 78.233) * 43758.5453) % 1;
        const lobes: Array<[number, number, number, number]> = [[0, 0.14, 0, 0.74]];
        const ring = 8;
        for (let i = 0; i < ring; i++) {
          const ang = (i / ring) * Math.PI * 2 + seed * 3;
          const layer = i % 2 === 0 ? 0 : 1;
          lobes.push([
            Math.cos(ang) * radius * (0.5 + 0.1 * layer),
            (layer === 0 ? -0.04 : 0.16) * obs.height,
            Math.sin(ang) * radius * (0.5 + 0.1 * layer),
            0.46 + 0.08 * ((i * 7) % 3),
          ]);
        }
        lobes.forEach(([lx, ly, lz, scale], idx) => {
          const lobe = new THREE.Mesh(
            new THREE.IcosahedronGeometry(radius * scale, 2),
            new THREE.MeshStandardMaterial({
              color: isSelected ? '#fbbf24' : greens[idx % greens.length],
              roughness: 0.9,
              flatShading: true,
            }),
          );
          lobe.scale.y = 0.88;
          lobe.position.set(obs.x + lx, canopyCenterY + ly, obs.z + lz);
          lobe.castShadow = true;
          lobe.receiveShadow = true;
          obsGroup.add(lobe);
        });
      } else if (obs.kind === 'wall') {
        const brickProps = { color: isSelected ? SEL : '#ffffff', roughness: 0.92, metalness: 0 } as const;
        const long = (obs.width >= obs.depth ? obs.width : obs.depth) / 1.7;
        const short = (obs.width >= obs.depth ? obs.depth : obs.width) / 1.7;
        const wallH = obs.height / 1.35;
        const brickX = obs.width >= obs.depth ? long : short;
        const brickZ = obs.width >= obs.depth ? short : long;
        const wallMesh = new THREE.Mesh(new THREE.BoxGeometry(obs.width, obs.height, obs.depth), [
          tiledMaterial(brickTex, brickZ, wallH, brickProps),
          tiledMaterial(brickTex, brickZ, wallH, brickProps),
          new THREE.MeshStandardMaterial({ color: '#b9b2a6', roughness: 0.9 }),
          new THREE.MeshStandardMaterial({ color: '#b9b2a6', roughness: 0.9 }),
          tiledMaterial(brickTex, brickX, wallH, brickProps),
          tiledMaterial(brickTex, brickX, wallH, brickProps),
        ]);
        wallMesh.position.set(obs.x, obs.y_base + obs.height * 0.5, obs.z);
        wallMesh.castShadow = true;
        wallMesh.receiveShadow = true;
        obsGroup.add(wallMesh);

        // Pilasters along the long side (kept inside the modelled footprint's height)
        const alongX = obs.width >= obs.depth;
        const length = alongX ? obs.width : obs.depth;
        const count = Math.max(2, Math.round(length / 3.2) + 1);
        for (let i = 0; i < count; i++) {
          const t = count === 1 ? 0.5 : i / (count - 1);
          const off = (t - 0.5) * (length - 0.4);
          const pil = new THREE.Mesh(
            new THREE.BoxGeometry(alongX ? 0.4 : obs.width + 0.14, obs.height, alongX ? obs.depth + 0.14 : 0.4),
            new THREE.MeshStandardMaterial({ color: isSelected ? SEL : '#8f4f3b', roughness: 0.92 }),
          );
          pil.position.set(obs.x + (alongX ? off : 0), obs.y_base + obs.height * 0.5, obs.z + (alongX ? 0 : off));
          pil.castShadow = true;
          pil.receiveShadow = true;
          obsGroup.add(pil);
        }

        // Concrete coping cap
        const cap = new THREE.Mesh(
          new THREE.BoxGeometry(obs.width + 0.16, 0.12, obs.depth + 0.16),
          new THREE.MeshStandardMaterial({ color: '#d4d0c8', roughness: 0.75 }),
        );
        cap.position.set(obs.x, obs.y_base + obs.height + 0.04, obs.z);
        cap.castShadow = true;
        obsGroup.add(cap);
      } else {
        // Building: facade bays scaled to real window size, ground-floor base and cornice band
        const floors = Math.max(1, obs.height / 3.1);
        const facade = { color: isSelected ? SEL : '#ffffff', roughness: 0.82, metalness: 0.02 } as const;
        const bayW = obs.width / 3.4;
        const bayD = obs.depth / 3.4;
        const roofMat = new THREE.MeshStandardMaterial({ color: '#4f5761', roughness: 0.9 });
        const bldgMesh = new THREE.Mesh(new THREE.BoxGeometry(obs.width, obs.height, obs.depth), [
          tiledMaterial(bldgTex, bayD, floors, facade),
          tiledMaterial(bldgTex, bayD, floors, facade),
          roofMat,
          roofMat,
          tiledMaterial(bldgTex, bayW, floors, facade),
          tiledMaterial(bldgTex, bayW, floors, facade),
        ]);
        bldgMesh.position.set(obs.x, obs.y_base + obs.height * 0.5, obs.z);
        bldgMesh.castShadow = true;
        bldgMesh.receiveShadow = true;
        obsGroup.add(bldgMesh);

        const base = new THREE.Mesh(
          new THREE.BoxGeometry(obs.width + 0.18, 0.9, obs.depth + 0.18),
          new THREE.MeshStandardMaterial({ color: isSelected ? SEL : '#8a8478', roughness: 0.9 }),
        );
        base.position.set(obs.x, obs.y_base + 0.45, obs.z);
        base.castShadow = true;
        base.receiveShadow = true;
        obsGroup.add(base);

        const roofCap = new THREE.Mesh(
          new THREE.BoxGeometry(obs.width + 0.2, 0.25, obs.depth + 0.2),
          new THREE.MeshStandardMaterial({ color: '#3f464f', roughness: 0.85 }),
        );
        roofCap.position.set(obs.x, obs.y_base + obs.height + 0.1, obs.z);
        roofCap.castShadow = true;
        roofCap.receiveShadow = true;
        obsGroup.add(roofCap);
      }

      group.add(obsGroup);
    }
  }, [panels, obstacles, selectedId]);

  return <div ref={mountRef} className="viewport-canvas" />;
};
