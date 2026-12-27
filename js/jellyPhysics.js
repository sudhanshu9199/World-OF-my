/**
 * Coupled damped spring-mass physics engine for the 3D jelly word.
 * Models volume-preserving squash/stretch, lateral/depth shear whip,
 * torsional twist, surface jiggle energy, and neighbor wave coupling.
 */
export class JellyPhysicsSystem {
  constructor(letterMeshes) {
    this.meshes = letterMeshes;
    this.count = letterMeshes.length;
    this.elapsed = 0;
    this.lastTriggerTime = -1;
    this.triggerCooldown = 0.16; // prevents accidental double-fire on rapid clicks

    this.states = letterMeshes.map((mesh, index) => ({
      index,
      baseX: mesh.position.x,
      baseY: mesh.position.y,
      baseZ: mesh.position.z,

      squash: 0,
      squashVel: 0,

      posY: 0,
      posYVel: 0,

      bendX: 0,
      bendXVel: 0,

      bendZ: 0,
      bendZVel: 0,

      twist: 0,
      twistVel: 0,

      wobbleEnergy: 0,
      wobblePhase: index * 0.7,

      // Ring buffer of active capillary wave sources on this letter's surface
      waves: Array.from({ length: 4 }, () => ({
        originX: 0,
        originY: 0,
        originZ: 0,
        age: 0,
        amplitude: 0,
        active: false,
      })),
      nextWaveSlot: 0,
    }));

    // Pre-allocated impulse pool & coupling buffers (zero runtime GC allocations)
    this._impulsePool = Array.from({ length: 32 }, () => ({
      active: false,
      targetIndex: 0,
      fireAt: 0,
      squashVel: 0,
      posYVel: 0,
      bendXVel: 0,
      bendZVel: 0,
      twistVel: 0,
      wobbleEnergy: 0,
    }));
    this._coupleSquash = new Float32Array(this.count);
    this._couplePosY = new Float32Array(this.count);
  }

  _queueImpulse(targetIndex, fireAt, squashVel, posYVel, bendXVel, bendZVel, twistVel, wobbleEnergy) {
    for (let p = 0; p < this._impulsePool.length; p++) {
      const slot = this._impulsePool[p];
      if (!slot.active) {
        slot.active = true;
        slot.targetIndex = targetIndex;
        slot.fireAt = fireAt;
        slot.squashVel = squashVel;
        slot.posYVel = posYVel;
        slot.bendXVel = bendXVel;
        slot.bendZVel = bendZVel;
        slot.twistVel = twistVel;
        slot.wobbleEnergy = wobbleEnergy;
        return;
      }
    }
  }

  /**
   * Triggers a physically-modeled dispersive capillary wave packet radiating from
   * the exact local hit point on hitIndex, propagating seamlessly across neighboring
   * letters with inter-letter transmission attenuation and delayed elastic recoil.
   */
  triggerCapillaryWave(hitIndex, localPoint, localNormal = null) {
    if (hitIndex < 0 || hitIndex >= this.count || !localPoint) return false;
    if (this.elapsed - this.lastTriggerTime < 0.08) {
      return false;
    }
    this.lastTriggerTime = this.elapsed;

    const hitState = this.states[hitIndex];
    const nx = localNormal ? localNormal.x : 0;
    const ny = localNormal ? localNormal.y : 0;
    const nz = localNormal ? localNormal.z : 1;

    const maxNeighborDist = 4;
    for (let i = 0; i < this.count; i++) {
      const dist = Math.abs(i - hitIndex);
      if (dist > maxNeighborDist) continue;

      const s = this.states[i];
      const transmission = Math.pow(0.82, dist);

      // Express the exact impact origin in letter i's local rest space so the
      // circular wavefront continues seamlessly across the inter-letter gaps.
      const slot = s.waves[s.nextWaveSlot];
      slot.originX = localPoint.x + (hitState.baseX - s.baseX);
      slot.originY = localPoint.y;
      slot.originZ = localPoint.z;
      slot.age = 0;
      slot.amplitude = 0.15 * transmission;
      slot.active = true;
      s.nextWaveSlot = (s.nextWaveSlot + 1) % s.waves.length;

      // Elastic tap recoil: immediate on hit letter, delayed by acoustic travel time on neighbors
      const recoilFalloff = Math.pow(0.55, dist);
      const delay = dist * 0.055;
      const dir = i === hitIndex ? -nx : Math.sign(i - hitIndex);

      const sq = -1.35 * recoilFalloff;
      const py = (-ny * 0.55 - 0.35) * recoilFalloff;
      const bx = (dir * 0.65 - (i === hitIndex ? localPoint.x * 0.45 : 0)) * recoilFalloff;
      const bz = -nz * 0.72 * recoilFalloff;
      const tw = (i === hitIndex ? -localPoint.x * 0.75 : dir * 0.45) * recoilFalloff;
      const wb = 0.015 * recoilFalloff;

      if (delay === 0) {
        s.squashVel = clamp(s.squashVel + sq, -9.5, 9.5);
        s.posYVel = clamp(s.posYVel + py, -4.0, 4.0);
        s.bendXVel = clamp(s.bendXVel + bx, -5.0, 5.0);
        s.bendZVel = clamp(s.bendZVel + bz, -5.0, 5.0);
        s.twistVel = clamp(s.twistVel + tw, -6.0, 6.0);
        s.wobbleEnergy = Math.min(s.wobbleEnergy + wb, 0.065);
      } else {
        this._queueImpulse(i, this.elapsed + delay, sq, py, bx, bz, tw, wb);
      }
    }

    return true;
  }

  /**
   * Triggers a soft-body jelly deformation centered on hitIndex.
   * Safe to call while already wobbling: impulses are added smoothly.
   */
  triggerSquish(hitIndex = Math.floor(this.count / 2), hitOffsetX = 0) {
    if (this.elapsed - this.lastTriggerTime < this.triggerCooldown) {
      return false;
    }
    this.lastTriggerTime = this.elapsed;

    for (let i = 0; i < this.count; i++) {
      const dist = Math.abs(i - hitIndex);
      const falloff = Math.exp(-dist * 0.15);
      const delay = dist * 0.036;

      // Slight per-letter variation while preserving word-wide synchronization
      const dir = i === hitIndex ? (hitOffsetX >= 0 ? -1 : 1) : Math.sign(i - hitIndex);
      const alt = i % 2 === 0 ? 1 : -1;

      this._queueImpulse(
        i,
        this.elapsed + delay,
        -5.4 * falloff,
        -1.45 * falloff,
        dir * (1.55 * falloff + 0.35),
        alt * 1.15 * falloff + 0.6 * falloff,
        dir * 2.2 * falloff,
        0.042 * falloff
      );
    }

    return true;
  }

  update(rawDt) {
    const dt = Math.min(rawDt, 0.05);
    this.elapsed += dt;

    // Fire any pooled wave impulses whose delay has arrived (zero-GC)
    for (let i = 0; i < this._impulsePool.length; i++) {
      const imp = this._impulsePool[i];
      if (imp.active && this.elapsed >= imp.fireAt) {
        const s = this.states[imp.targetIndex];
        s.squashVel = clamp(s.squashVel + imp.squashVel, -9.5, 9.5);
        s.posYVel = clamp(s.posYVel + imp.posYVel, -4.0, 4.0);
        s.bendXVel = clamp(s.bendXVel + imp.bendXVel, -5.0, 5.0);
        s.bendZVel = clamp(s.bendZVel + imp.bendZVel, -5.0, 5.0);
        s.twistVel = clamp(s.twistVel + imp.twistVel, -6.0, 6.0);
        s.wobbleEnergy = Math.min(s.wobbleEnergy + imp.wobbleEnergy, 0.065);
        imp.active = false;
      }
    }

    // Two sub-steps for crisp, unconditional spring stability
    const subSteps = 2;
    const h = dt / subSteps;

    // Spring constants tuned for soft, bouncy, gelatinous motion
    const kSquash = 145.0;
    const cSquash = 5.4;

    const kPosY = 120.0;
    const cPosY = 5.2;

    const kBend = 105.0;
    const cBend = 4.6;

    const kTwist = 95.0;
    const cTwist = 4.4;

    const kCouple = 26.0;

    for (let step = 0; step < subSteps; step++) {
      // Compute neighbor coupling forces using pre-allocated buffers
      const coupleSquash = this._coupleSquash;
      const couplePosY = this._couplePosY;
      coupleSquash.fill(0);
      couplePosY.fill(0);

      for (let i = 0; i < this.count; i++) {
        const cur = this.states[i];
        if (i > 0) {
          const left = this.states[i - 1];
          coupleSquash[i] += (left.squash - cur.squash) * kCouple;
          couplePosY[i] += (left.posY - cur.posY) * kCouple;
        }
        if (i < this.count - 1) {
          const right = this.states[i + 1];
          coupleSquash[i] += (right.squash - cur.squash) * kCouple;
          couplePosY[i] += (right.posY - cur.posY) * kCouple;
        }
      }

      for (let i = 0; i < this.count; i++) {
        const s = this.states[i];

        const aSquash = -kSquash * s.squash - cSquash * s.squashVel + coupleSquash[i];
        s.squashVel += aSquash * h;
        s.squash = clamp(s.squash + s.squashVel * h, -0.42, 0.48);

        const aPosY = -kPosY * s.posY - cPosY * s.posYVel + couplePosY[i];
        s.posYVel += aPosY * h;
        s.posY += s.posYVel * h;

        const aBendX = -kBend * s.bendX - cBend * s.bendXVel;
        s.bendXVel += aBendX * h;
        s.bendX += s.bendXVel * h;

        const aBendZ = -kBend * s.bendZ - cBend * s.bendZVel;
        s.bendZVel += aBendZ * h;
        s.bendZ += s.bendZVel * h;

        const aTwist = -kTwist * s.twist - cTwist * s.twistVel;
        s.twistVel += aTwist * h;
        s.twist += s.twistVel * h;

        s.wobbleEnergy *= Math.exp(-2.8 * h);
        s.wobblePhase += h * 18.5;
      }
    }

    // Apply combined idle + spring state to each letter mesh & shader uniforms
    for (let i = 0; i < this.count; i++) {
      const s = this.states[i];
      const mesh = this.meshes[i];
      const uniforms = mesh.material.userData.jellyUniforms;

      // Subtle, slow, continuous idle floating & breathing
      const phase = this.elapsed * 1.35 - i * 0.44;
      const idleY = Math.sin(phase) * 0.055;
      const idleSquash = Math.sin(phase - 0.55) * 0.016;
      const idleBendX = Math.cos(this.elapsed * 0.9 - i * 0.35) * 0.014;
      const idleBendZ = Math.sin(this.elapsed * 1.05 - i * 0.5) * 0.012;

      mesh.position.set(s.baseX, s.baseY + s.posY + idleY, s.baseZ);

      uniforms.uSquash.value = s.squash + idleSquash;
      uniforms.uBend.value.set(s.bendX + idleBendX, s.bendZ + idleBendZ);
      uniforms.uTwist.value = s.twist;
      uniforms.uWobbleAmp.value = s.wobbleEnergy;
      uniforms.uWobblePhase.value = s.wobblePhase;

      // Advance active capillary waves and sync GPU uniforms
      const waveOrigins = uniforms.uWaveOrigins.value;
      const waveParams = uniforms.uWaveParams.value;
      for (let w = 0; w < s.waves.length; w++) {
        const wave = s.waves[w];
        if (wave.active) {
          wave.age += dt;
          if (wave.age > 4.2) {
            wave.active = false;
          }
        }
        waveOrigins[w].set(wave.originX, wave.originY, wave.originZ);
        waveParams[w].set(wave.age, wave.amplitude, wave.active ? 1.0 : 0.0, 0.0);
      }
    }
  }
}

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}
