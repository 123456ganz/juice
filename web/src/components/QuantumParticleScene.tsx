'use client';

import { useEffect, useRef } from 'react';
import * as THREE from 'three';

export type SculptureMode = 'auto' | 'dome' | 'torus' | 'starfield';

interface QuantumParticleSceneProps {
  /** 'overview' enables scroll-driven 3D choreography; 'workspace' uses gentle deep starfield */
  pageMode: 'overview' | 'workspace';
  manualMode: SculptureMode;
}

const PARTICLE_COUNT = 7500;

const VERTEX_SHADER = `
  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uSizeScale;
  attribute float aScale;
  attribute float aPhase;
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vColor = color;
    vec3 pos = position;

    // Gentle unified harmonic swell (no high-frequency vibration)
    float swell = sin(uTime * 0.65 + pos.y * 0.9) * 0.018;
    pos += normalize(pos + vec3(0.0001)) * swell;

    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    float depthAtten = 28.0 / max(1.5, -mvPosition.z);
    gl_PointSize = clamp(aScale * depthAtten * uPixelRatio * uSizeScale, 1.2, 13.0);
    vAlpha = 0.68 + 0.32 * sin(uTime * 0.55 + aPhase);
  }
`;

const FRAGMENT_SHADER = `
  uniform float uGlobalAlpha;
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vec2 uv = gl_PointCoord - vec2(0.5);
    float d = length(uv);
    if (d > 0.5) discard;

    // Luminous hot core + silky bokeh halo
    float core = smoothstep(0.5, 0.05, d);
    float glow = pow(core, 2.1);
    gl_FragColor = vec4(vColor * (0.95 + core * 0.45), glow * vAlpha * uGlobalAlpha);
  }
`;

/**
 * Full-bleed 60fps Three.js WebGL 3D Particle Sculpture:
 * Morphs seamlessly between:
 *  1) Luminous Organic ZK Neural Dome (Hero Right)
 *  2) 3-Layer Nym Mixnet Torus Knot (Scroll Section 2 Left)
 *  3) Dispersed Ambient Deep-Space Starfield (Manifesto & Workspaces)
 */
export function QuantumParticleScene({ pageMode, manualMode }: QuantumParticleSceneProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const modeRef = useRef({ pageMode, manualMode });
  modeRef.current = { pageMode, manualMode };

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      return;
    }

    const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setClearColor(0x040407, 1);
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(
      46,
      window.innerWidth / window.innerHeight,
      0.1,
      100
    );
    camera.position.set(0, 0, 7.6);

    // Precompute 3 morph target geometries
    const domePos = new Float32Array(PARTICLE_COUNT * 3);
    const torusPos = new Float32Array(PARTICLE_COUNT * 3);
    const starPos = new Float32Array(PARTICLE_COUNT * 3);
    const currentPos = new Float32Array(PARTICLE_COUNT * 3);
    const colors = new Float32Array(PARTICLE_COUNT * 3);
    const scales = new Float32Array(PARTICLE_COUNT);
    const phases = new Float32Array(PARTICLE_COUNT);

    // Multi-spectral luminous palette inspired by Panel 2 ("Unlock collective wisdom.")
    const cGold = new THREE.Color('#F5B942');
    const cAmber = new THREE.Color('#FB923C');
    const cViolet = new THREE.Color('#8B5CF6');
    const cMagenta = new THREE.Color('#EC4899');
    const cCyan = new THREE.Color('#22D3EE');
    const cWhite = new THREE.Color('#F8FAFC');
    const tmpColor = new THREE.Color();

    const goldenAngle = Math.PI * (3 - Math.sqrt(5));

    for (let i = 0; i < PARTICLE_COUNT; i++) {
      const i3 = i * 3;
      const frac = i / PARTICLE_COUNT;

      // 1) Organic ZK Cryptographic Dome / Neural Brain Shell
      const yBase = 1 - frac * 2;
      const radiusAtY = Math.sqrt(Math.max(0, 1 - yBase * yBase));
      const theta = goldenAngle * i;
      const nx = Math.cos(theta) * radiusAtY;
      const ny = yBase;
      const nz = Math.sin(theta) * radiusAtY;

      // Sculpted harmonic folds + subtle lower stem silhouette like a glowing neural dome
      const folds =
        1.0 +
        0.13 * Math.sin(nx * 5.2 + ny * 3.4) * Math.cos(nz * 4.8) +
        0.07 * Math.sin(ny * 9.0 + theta * 2.0);
      const shellDepth = i % 5 === 0 ? 0.62 + (i % 17) * 0.02 : 1.0;
      const rDome = 2.18 * folds * shellDepth;

      // Slightly wider dome horizontally, subtly tapered at base
      const domeX = nx * rDome * 1.12;
      const domeY = ny * rDome * 0.94 + (ny < -0.55 ? (ny + 0.55) * 0.45 : 0);
      const domeZ = nz * rDome * 1.02;

      domePos[i3] = domeX;
      domePos[i3 + 1] = domeY;
      domePos[i3 + 2] = domeZ;

      // 2) 3-Layer Nym Mixnet Torus Knot (3-Hop Sphinx Routing Sculpture)
      const u = frac * Math.PI * 2 * 3;
      const v = (i % 97) * ((Math.PI * 2) / 97);
      const p = 2;
      const q = 3;
      const rKnot = 1.48 + 0.45 * Math.cos(q * u);
      const knotX = rKnot * Math.cos(p * u);
      const knotY = rKnot * Math.sin(p * u);
      const knotZ = 0.55 * Math.sin(q * u);
      const tubeR = 0.28 + (i % 7) * 0.035;
      torusPos[i3] = knotX + Math.cos(v) * tubeR;
      torusPos[i3 + 1] = knotY + Math.sin(v) * tubeR;
      torusPos[i3 + 2] = knotZ + Math.sin(v + u) * tubeR;

      // 3) Wide Dispersed Cosmic Starfield (Manifesto & Workspaces)
      const spreadR = 3.2 + Math.pow((i * 7919) % 1000 / 1000, 0.65) * 9.5;
      const sTheta = ((i * 104729) % 10000) / 10000 * Math.PI * 2;
      const sPhi = Math.acos(2 * (((i * 3571) % 10000) / 10000) - 1);
      starPos[i3] = spreadR * Math.sin(sPhi) * Math.cos(sTheta) * 1.35;
      starPos[i3 + 1] = spreadR * Math.sin(sPhi) * Math.sin(sTheta) * 0.9;
      starPos[i3 + 2] = spreadR * Math.cos(sPhi) * 0.7 - 1.5;

      // Initialize at dome
      currentPos[i3] = domePos[i3];
      currentPos[i3 + 1] = domePos[i3 + 1];
      currentPos[i3 + 2] = domePos[i3 + 2];

      // Luminous spectral color gradient based on 3D dome angle & height
      const band = (ny + 1) * 0.5;
      const radial = Math.atan2(nz, nx);
      if (band < 0.34) {
        tmpColor.copy(cGold).lerp(cAmber, (i % 10) / 10);
      } else if (band < 0.68) {
        tmpColor.copy(cViolet).lerp(radial > 0 ? cMagenta : cCyan, 0.42);
      } else {
        tmpColor.copy(cCyan).lerp(cViolet, 0.55);
      }
      if (i % 19 === 0) tmpColor.lerp(cWhite, 0.55);

      colors[i3] = tmpColor.r;
      colors[i3 + 1] = tmpColor.g;
      colors[i3 + 2] = tmpColor.b;

      scales[i] = 0.55 + ((i * 31) % 100) / 100 * 1.55;
      phases[i] = ((i * 17) % 628) / 100;
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(currentPos, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geometry.setAttribute('aScale', new THREE.BufferAttribute(scales, 1));
    geometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));

    const material = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: pixelRatio },
        uSizeScale: { value: 1.0 },
        uGlobalAlpha: { value: 0.88 },
      },
      vertexShader: VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    const points = new THREE.Points(geometry, material);
    const group = new THREE.Group();
    group.add(points);

    // Subtle glowing wireframe crystal accent (like Panel 2's top floating diamond!)
    const diamondGeo = new THREE.OctahedronGeometry(0.32, 0);
    const diamondEdges = new THREE.EdgesGeometry(diamondGeo);
    const diamondMat = new THREE.LineBasicMaterial({
      color: 0xf5b942,
      transparent: true,
      opacity: 0.45,
    });
    const diamond = new THREE.LineSegments(diamondEdges, diamondMat);
    diamond.position.set(-2.9, 2.15, 0.5);
    scene.add(diamond);

    scene.add(group);

    // Mouse interaction state
    const pointer = { x: 0, y: 0, targetX: 0, targetY: 0 };
    const onMouseMove = (e: MouseEvent) => {
      pointer.targetX = (e.clientX / window.innerWidth) * 2 - 1;
      pointer.targetY = -(e.clientY / window.innerHeight) * 2 + 1;
    };
    window.addEventListener('mousemove', onMouseMove, { passive: true });

    const onResize = () => {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
      material.uniforms.uPixelRatio.value = Math.min(window.devicePixelRatio || 1, 2);
    };
    window.addEventListener('resize', onResize);

    // Smooth morph state
    let morphDome = 1;
    let morphTorus = 0;
    let morphStar = 0;
    let currentX = 1.75;
    let currentY = -0.1;

    let animId = 0;
    const clock = new THREE.Clock();

    const animate = () => {
      const elapsed = clock.getElapsedTime();
      material.uniforms.uTime.value = elapsed;

      pointer.x += (pointer.targetX - pointer.x) * 0.05;
      pointer.y += (pointer.targetY - pointer.y) * 0.05;

      const { pageMode: pm, manualMode: mm } = modeRef.current;
      const isMobile = window.innerWidth < 1024;

      // Determine target morph weights and horizontal staging
      let tDome = 0;
      let tTorus = 0;
      let tStar = 0;
      let targetX = 0;
      let targetY = 0;
      let targetSizeScale = 1.0;
      let targetGlobalAlpha = 0.88;

      if (pm === 'workspace') {
        tStar = 1;
        targetX = 0;
        targetY = 0;
        targetSizeScale = 0.55;
        targetGlobalAlpha = 0.34;
      } else if (mm !== 'auto') {
        if (mm === 'dome') {
          tDome = 1;
          targetX = isMobile ? 0 : 1.85;
          targetY = isMobile ? -0.3 : -0.05;
        } else if (mm === 'torus') {
          tTorus = 1;
          targetX = isMobile ? 0 : 1.75;
          targetY = 0;
        } else {
          tStar = 1;
          targetX = 0;
          targetY = 0;
          targetSizeScale = 0.85;
        }
      } else {
        // Scroll-driven choreography on Overview page
        const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
        const scrollP = Math.min(1, Math.max(0, window.scrollY / maxScroll));

        if (scrollP < 0.42) {
          // Hero (Dome on Right) -> Section 2 (Torus on Left)
          const k = Math.min(1, Math.max(0, (scrollP - 0.08) / 0.3));
          const ease = k * k * (3 - 2 * k);
          tDome = 1 - ease;
          tTorus = ease;
          targetX = isMobile ? 0 : 1.88 * (1 - ease) + -1.85 * ease;
          targetY = isMobile ? -0.25 : -0.05;
        } else {
          // Section 2 (Torus on Left) -> Section 3 (Dispersed Starfield Center)
          const k = Math.min(1, Math.max(0, (scrollP - 0.45) / 0.28));
          const ease = k * k * (3 - 2 * k);
          tTorus = 1 - ease;
          tStar = ease;
          targetX = isMobile ? 0 : -1.85 * (1 - ease);
          targetY = 0;
          targetSizeScale = 1.0 - ease * 0.22;
        }
      }

      // Lerp morph weights smoothly (calmer transition prevents burst jitter behind glass)
      morphDome += (tDome - morphDome) * 0.045;
      morphTorus += (tTorus - morphTorus) * 0.045;
      morphStar += (tStar - morphStar) * 0.045;
      currentX += (targetX - currentX) * 0.045;
      currentY += (targetY - currentY) * 0.045;
      material.uniforms.uSizeScale.value +=
        (targetSizeScale - material.uniforms.uSizeScale.value) * 0.05;
      material.uniforms.uGlobalAlpha.value +=
        (targetGlobalAlpha - material.uniforms.uGlobalAlpha.value) * 0.06;

      // Update particle positions
      const posAttr = geometry.attributes.position as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      for (let i = 0; i < PARTICLE_COUNT * 3; i++) {
        arr[i] =
          domePos[i] * morphDome + torusPos[i] * morphTorus + starPos[i] * morphStar;
      }
      posAttr.needsUpdate = true;

      // Smooth 3D rotation + cursor tilt
      group.position.set(currentX, currentY, 0);
      group.rotation.y = elapsed * 0.14 + pointer.x * 0.35;
      group.rotation.x = Math.sin(elapsed * 0.2) * 0.08 - pointer.y * 0.22;

      // Floating geometric wireframe diamond
      diamond.visible = pm === 'overview' && morphStar < 0.7;
      diamond.rotation.x = elapsed * 0.35;
      diamond.rotation.y = elapsed * 0.5;
      diamond.position.y = 2.15 + Math.sin(elapsed * 0.9) * 0.14;
      diamondMat.opacity = Math.max(0, (1 - morphStar) * 0.42);

      renderer.render(scene, camera);
      animId = requestAnimationFrame(animate);
    };

    animId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('resize', onResize);
      geometry.dispose();
      material.dispose();
      diamondGeo.dispose();
      diamondEdges.dispose();
      diamondMat.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div
      ref={mountRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0"
    />
  );
}
