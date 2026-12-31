import * as THREE from 'three';

interface ParticleSlot {
  active: boolean;
  age: number;
  life: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  drag: number;
  gravity: number;
  startScale: number;
  endScale: number;
  stretchZ: number;
  rotX: number;
  rotY: number;
  rotZ: number;
  spinSpeed: number;
  r: number;
  g: number;
  b: number;
}

interface EmpRingSlot {
  active: boolean;
  age: number;
  life: number;
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
}

const NORMAL_POOL_SIZE = 140;
const ADDITIVE_POOL_SIZE = 140;
const EMP_RING_POOL_SIZE = 4;

/**
 * Lightweight zero-GC pooled 3D particle manager for drift smoke, nitro flames,
 * West Lake water wakes, collision sparks, EMP shockwaves, and collectible bursts.
 */
export class ParticleSystem {
  private readonly normalMesh: THREE.InstancedMesh;
  private readonly additiveMesh: THREE.InstancedMesh;
  private readonly normalSlots: ParticleSlot[];
  private readonly additiveSlots: ParticleSlot[];
  private readonly empRings: EmpRingSlot[];

  private normalCursor = 0;
  private additiveCursor = 0;
  private empCursor = 0;

  // Scratch math objects to guarantee zero per-frame allocations
  private readonly scratchMatrix = new THREE.Matrix4();
  private readonly scratchPos = new THREE.Vector3();
  private readonly scratchQuat = new THREE.Quaternion();
  private readonly scratchEuler = new THREE.Euler();
  private readonly scratchScale = new THREE.Vector3();
  private readonly scratchColor = new THREE.Color();

  constructor(scene: THREE.Scene) {
    const smokeGeo = new THREE.IcosahedronGeometry(0.42, 0);
    const sparkGeo = new THREE.OctahedronGeometry(0.32, 0);

    const normalMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });

    const additiveMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    this.normalMesh = new THREE.InstancedMesh(smokeGeo, normalMat, NORMAL_POOL_SIZE);
    this.normalMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.normalMesh.frustumCulled = false;

    this.additiveMesh = new THREE.InstancedMesh(sparkGeo, additiveMat, ADDITIVE_POOL_SIZE);
    this.additiveMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.additiveMesh.frustumCulled = false;

    this.normalSlots = this.initPool(this.normalMesh, NORMAL_POOL_SIZE);
    this.additiveSlots = this.initPool(this.additiveMesh, ADDITIVE_POOL_SIZE);

    scene.add(this.normalMesh);
    scene.add(this.additiveMesh);

    // Pooled expanding bright cyan torus shockwaves for EMP blasts
    this.empRings = [];
    const ringGeo = new THREE.TorusGeometry(1.0, 0.14, 10, 42);
    ringGeo.rotateX(Math.PI / 2);

    for (let i = 0; i < EMP_RING_POOL_SIZE; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0x38f6ff,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(ringGeo, mat);
      mesh.visible = false;
      mesh.frustumCulled = false;
      scene.add(mesh);
      this.empRings.push({
        active: false,
        age: 0,
        life: 0.75,
        mesh,
        mat,
      });
    }
  }

  private initPool(instancedMesh: THREE.InstancedMesh, count: number): ParticleSlot[] {
    const slots: ParticleSlot[] = [];
    this.scratchPos.set(0, -1000, 0);
    this.scratchQuat.identity();
    this.scratchScale.set(0, 0, 0);
    this.scratchMatrix.compose(this.scratchPos, this.scratchQuat, this.scratchScale);
    this.scratchColor.setRGB(1, 1, 1);

    for (let i = 0; i < count; i++) {
      instancedMesh.setMatrixAt(i, this.scratchMatrix);
      instancedMesh.setColorAt(i, this.scratchColor);
      slots.push({
        active: false,
        age: 0,
        life: 1,
        x: 0,
        y: -1000,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        drag: 1,
        gravity: 0,
        startScale: 0.5,
        endScale: 1,
        stretchZ: 1,
        rotX: 0,
        rotY: 0,
        rotZ: 0,
        spinSpeed: 0,
        r: 1,
        g: 1,
        b: 1,
      });
    }

    instancedMesh.instanceMatrix.needsUpdate = true;
    if (instancedMesh.instanceColor) {
      instancedMesh.instanceColor.needsUpdate = true;
    }
    return slots;
  }

  private acquireNormal(): ParticleSlot {
    const slot = this.normalSlots[this.normalCursor];
    this.normalCursor = (this.normalCursor + 1) % NORMAL_POOL_SIZE;
    return slot;
  }

  private acquireAdditive(): ParticleSlot {
    const slot = this.additiveSlots[this.additiveCursor];
    this.additiveCursor = (this.additiveCursor + 1) % ADDITIVE_POOL_SIZE;
    return slot;
  }

  /**
   * Emits soft billowing tire smoke puffs during drifting or burnout.
   */
  public emitDriftSmoke(x: number, y: number, z: number, vx: number, vz: number): void {
    for (let i = 0; i < 2; i++) {
      const p = this.acquireNormal();
      p.active = true;
      p.age = 0;
      p.life = 0.55 + Math.random() * 0.35;
      p.x = x + (Math.random() - 0.5) * 0.35;
      p.y = y + 0.12 + Math.random() * 0.12;
      p.z = z + (Math.random() - 0.5) * 0.35;
      p.vx = vx * 0.22 + (Math.random() - 0.5) * 2.2;
      p.vy = 0.9 + Math.random() * 1.1;
      p.vz = vz * 0.22 + (Math.random() - 0.5) * 2.2;
      p.drag = 2.6;
      p.gravity = -0.5; // slight buoyancy
      p.startScale = 0.45 + Math.random() * 0.2;
      p.endScale = 2.1 + Math.random() * 0.7;
      p.stretchZ = 1.0;
      p.rotX = Math.random() * Math.PI;
      p.rotY = Math.random() * Math.PI;
      p.rotZ = Math.random() * Math.PI;
      p.spinSpeed = (Math.random() - 0.5) * 3.0;
      const shade = 0.76 + Math.random() * 0.18;
      p.r = shade;
      p.g = shade * 0.98;
      p.b = Math.min(1, shade * 1.04);
    }
  }

  /**
   * Emits bright cyan/orange additive nitro exhaust jets along (dirX, dirZ).
   */
  public emitNitroFlame(x: number, y: number, z: number, dirX: number, dirZ: number): void {
    const len = Math.hypot(dirX, dirZ) || 1;
    const dx = dirX / len;
    const dz = dirZ / len;

    for (let i = 0; i < 2; i++) {
      const p = this.acquireAdditive();
      p.active = true;
      p.age = 0;
      p.life = 0.16 + Math.random() * 0.14;
      p.x = x + (Math.random() - 0.5) * 0.18;
      p.y = y + (Math.random() - 0.5) * 0.12;
      p.z = z + (Math.random() - 0.5) * 0.18;
      const jetSpeed = 7.5 + Math.random() * 5.5;
      p.vx = dx * jetSpeed + (Math.random() - 0.5) * 1.6;
      p.vy = 0.4 + (Math.random() - 0.5) * 0.9;
      p.vz = dz * jetSpeed + (Math.random() - 0.5) * 1.6;
      p.drag = 4.2;
      p.gravity = 0;
      p.startScale = 0.62 + Math.random() * 0.25;
      p.endScale = 0.08;
      p.stretchZ = 1.6;
      p.rotX = Math.random() * Math.PI;
      p.rotY = Math.atan2(dx, dz);
      p.rotZ = 0;
      p.spinSpeed = 6.0;

      // Blend futuristic electric cyan core with hot gold-orange tip
      if (i === 0 || Math.random() < 0.62) {
        p.r = 0.18;
        p.g = 0.92;
        p.b = 1.0;
      } else {
        p.r = 1.0;
        p.g = 0.55;
        p.b = 0.15;
      }
    }
  }

  /**
   * Emits frothy white-aqua spray particles behind speedboats or at shore splashes.
   */
  public emitWaterWake(x: number, y: number, z: number, vx: number, vz: number): void {
    for (let i = 0; i < 2; i++) {
      const p = this.acquireNormal();
      p.active = true;
      p.age = 0;
      p.life = 0.48 + Math.random() * 0.36;
      p.x = x + (Math.random() - 0.5) * 0.65;
      p.y = y + 0.08 + Math.random() * 0.18;
      p.z = z + (Math.random() - 0.5) * 0.65;
      p.vx = vx * 0.18 + (Math.random() - 0.5) * 3.4;
      p.vy = 1.4 + Math.random() * 1.9;
      p.vz = vz * 0.18 + (Math.random() - 0.5) * 3.4;
      p.drag = 2.4;
      p.gravity = 7.5;
      p.startScale = 0.48 + Math.random() * 0.25;
      p.endScale = 1.55 + Math.random() * 0.5;
      p.stretchZ = 1.0;
      p.rotX = Math.random() * Math.PI;
      p.rotY = Math.random() * Math.PI;
      p.rotZ = Math.random() * Math.PI;
      p.spinSpeed = (Math.random() - 0.5) * 4.0;
      p.r = 0.82 + Math.random() * 0.16;
      p.g = 0.96;
      p.b = 1.0;
    }
  }

  /**
   * Emits bright metallic collision or EMP-stun sparks.
   */
  public emitSparks(x: number, y: number, z: number, count = 10): void {
    const n = Math.min(Math.max(1, Math.floor(count)), 28);
    for (let i = 0; i < n; i++) {
      const p = this.acquireAdditive();
      const angle = Math.random() * Math.PI * 2;
      const spd = 4.0 + Math.random() * 9.5;
      p.active = true;
      p.age = 0;
      p.life = 0.24 + Math.random() * 0.28;
      p.x = x + (Math.random() - 0.5) * 0.25;
      p.y = y + (Math.random() - 0.5) * 0.25;
      p.z = z + (Math.random() - 0.5) * 0.25;
      p.vx = Math.cos(angle) * spd;
      p.vy = 2.5 + Math.random() * 5.8;
      p.vz = Math.sin(angle) * spd;
      p.drag = 1.5;
      p.gravity = 19.0;
      p.startScale = 0.32 + Math.random() * 0.2;
      p.endScale = 0.04;
      p.stretchZ = 2.2;
      p.rotX = Math.random() * Math.PI;
      p.rotY = angle;
      p.rotZ = 0;
      p.spinSpeed = 10.0;
      p.r = 1.0;
      p.g = 0.68 + Math.random() * 0.3;
      p.b = 0.2 + Math.random() * 0.25;
    }
  }

  /**
   * Emits an expanding bright cyan torus shockwave ring + radial electric burst.
   */
  public emitEmpWave(x: number, y: number, z: number): void {
    const ring = this.empRings[this.empCursor];
    this.empCursor = (this.empCursor + 1) % EMP_RING_POOL_SIZE;

    ring.active = true;
    ring.age = 0;
    ring.life = 0.78;
    ring.mesh.position.set(x, y + 0.55, z);
    ring.mesh.scale.set(1, 1, 1);
    ring.mat.opacity = 0.96;
    ring.mesh.visible = true;

    // Companion radial ring of electric cyan sparks
    const sparkCount = 18;
    for (let i = 0; i < sparkCount; i++) {
      const p = this.acquireAdditive();
      const angle = (i / sparkCount) * Math.PI * 2 + Math.random() * 0.15;
      const spd = 16.0 + Math.random() * 9.0;
      p.active = true;
      p.age = 0;
      p.life = 0.42 + Math.random() * 0.24;
      p.x = x + Math.cos(angle) * 1.2;
      p.y = y + 0.5 + Math.random() * 0.4;
      p.z = z + Math.sin(angle) * 1.2;
      p.vx = Math.cos(angle) * spd;
      p.vy = 1.2 + Math.random() * 2.2;
      p.vz = Math.sin(angle) * spd;
      p.drag = 2.2;
      p.gravity = 3.5;
      p.startScale = 0.58;
      p.endScale = 0.05;
      p.stretchZ = 2.0;
      p.rotX = 0;
      p.rotY = angle;
      p.rotZ = 0;
      p.spinSpeed = 8.0;
      p.r = 0.18;
      p.g = 0.96;
      p.b = 1.0;
    }
  }

  /**
   * Emits a celebratory sparkling burst for Jade collectibles, stunts, and checkpoints.
   */
  public emitCollectBurst(x: number, y: number, z: number, color = 0x2ef5d0): void {
    this.scratchColor.setHex(color);
    const baseR = this.scratchColor.r;
    const baseG = this.scratchColor.g;
    const baseB = this.scratchColor.b;

    const count = 20;
    for (let i = 0; i < count; i++) {
      const p = this.acquireAdditive();
      const angle = (i / count) * Math.PI * 2 + Math.random() * 0.3;
      const horiz = 2.5 + Math.random() * 6.5;
      p.active = true;
      p.age = 0;
      p.life = 0.55 + Math.random() * 0.4;
      p.x = x + (Math.random() - 0.5) * 0.4;
      p.y = y + (Math.random() - 0.5) * 0.4;
      p.z = z + (Math.random() - 0.5) * 0.4;
      p.vx = Math.cos(angle) * horiz;
      p.vy = 3.2 + Math.random() * 5.8;
      p.vz = Math.sin(angle) * horiz;
      p.drag = 2.1;
      p.gravity = 6.5;
      p.startScale = 0.52 + Math.random() * 0.25;
      p.endScale = 0.04;
      p.stretchZ = 1.25;
      p.rotX = Math.random() * Math.PI;
      p.rotY = Math.random() * Math.PI;
      p.rotZ = Math.random() * Math.PI;
      p.spinSpeed = 9.0;
      const mixWhite = Math.random() * 0.35;
      p.r = Math.min(1, baseR + mixWhite);
      p.g = Math.min(1, baseG + mixWhite);
      p.b = Math.min(1, baseB + mixWhite);
    }
  }

  public update(dt: number): void {
    const safeDt = Number.isFinite(dt) ? Math.min(Math.max(dt, 0), 0.1) : 0.016;
    if (safeDt <= 0) return;

    this.updatePool(this.normalSlots, this.normalMesh, safeDt, true);
    this.updatePool(this.additiveSlots, this.additiveMesh, safeDt, false);

    // Update expanding EMP shockwave rings
    for (let i = 0; i < this.empRings.length; i++) {
      const ring = this.empRings[i];
      if (!ring.active) continue;
      ring.age += safeDt;
      const t = ring.age / ring.life;
      if (t >= 1) {
        ring.active = false;
        ring.mesh.visible = false;
        ring.mat.opacity = 0;
        continue;
      }
      // Fast ease-out expansion from 1m to 28m
      const eased = 1 - Math.pow(1 - t, 2.4);
      const radius = 1.2 + eased * 27.0;
      const verticalThick = Math.max(0.25, 1.35 * (1 - t * 0.7));
      ring.mesh.scale.set(radius, verticalThick, radius);
      ring.mat.opacity = (1 - t) * (1 - t) * 0.95;
    }
  }

  private updatePool(
    slots: ParticleSlot[],
    instancedMesh: THREE.InstancedMesh,
    dt: number,
    fadeByShrinkingAtEnd: boolean,
  ): void {
    let dirty = false;

    for (let i = 0; i < slots.length; i++) {
      const p = slots[i];
      if (!p.active) continue;

      dirty = true;
      p.age += dt;
      const t = p.age / p.life;

      if (t >= 1) {
        p.active = false;
        this.scratchPos.set(0, -1000, 0);
        this.scratchQuat.identity();
        this.scratchScale.set(0, 0, 0);
        this.scratchMatrix.compose(this.scratchPos, this.scratchQuat, this.scratchScale);
        instancedMesh.setMatrixAt(i, this.scratchMatrix);
        continue;
      }

      const damp = Math.exp(-p.drag * dt);
      p.vx *= damp;
      p.vz *= damp;
      p.vy -= p.gravity * dt;

      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;

      p.rotX += p.spinSpeed * dt;
      p.rotY += p.spinSpeed * 0.7 * dt;

      let s = p.startScale + (p.endScale - p.startScale) * t;
      if (fadeByShrinkingAtEnd && t > 0.68) {
        const tail = 1 - (t - 0.68) / 0.32;
        s *= Math.max(0, tail);
      }

      this.scratchPos.set(p.x, p.y, p.z);
      this.scratchEuler.set(p.rotX, p.rotY, p.rotZ);
      this.scratchQuat.setFromEuler(this.scratchEuler);
      this.scratchScale.set(s, s, s * p.stretchZ);
      this.scratchMatrix.compose(this.scratchPos, this.scratchQuat, this.scratchScale);
      instancedMesh.setMatrixAt(i, this.scratchMatrix);

      // Fade brightness smoothly over lifetime (especially effective for additive blending)
      const brightness = fadeByShrinkingAtEnd ? 1.0 - t * 0.25 : 1.0 - t * t;
      this.scratchColor.setRGB(p.r * brightness, p.g * brightness, p.b * brightness);
      instancedMesh.setColorAt(i, this.scratchColor);
    }

    if (dirty) {
      instancedMesh.instanceMatrix.needsUpdate = true;
      if (instancedMesh.instanceColor) {
        instancedMesh.instanceColor.needsUpdate = true;
      }
    }
  }

  public dispose(scene: THREE.Scene): void {
    scene.remove(this.normalMesh);
    scene.remove(this.additiveMesh);
    this.normalMesh.geometry.dispose();
    (this.normalMesh.material as THREE.Material).dispose();
    this.additiveMesh.geometry.dispose();
    (this.additiveMesh.material as THREE.Material).dispose();

    for (let i = 0; i < this.empRings.length; i++) {
      const r = this.empRings[i];
      scene.remove(r.mesh);
      r.mat.dispose();
      if (i === 0) {
        r.mesh.geometry.dispose();
      }
    }
  }
}
