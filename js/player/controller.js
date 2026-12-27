import { Vector3, MathUtils } from 'three';
import { createAvatar } from './avatar.js';

export function createPlayer(scene, ground, blocked, cottages, parked = () => false) {
  const avatar = createAvatar();
  const { root } = avatar;
  root.visible = false;
  scene.add(root);
  const position = root.position;
  const velocity = new Vector3();
  const backward = new Vector3();
  const focus = new Vector3();
  let resetFocus = true;
  let height = 0, lift = 0, zoom = 0, firstPerson = false;
  const houses = cottages.map(({position, rotation, scale}) => ({
    x: position.x, z: position.z, cos: Math.cos(rotation.y), sin: Math.sin(rotation.y),
    width: 0.46 * scale.x + 0.09, depth: 0.37 * scale.z + 0.09
  }));

  function solid(x, z, inside) {
    if (blocked(x, z, inside)) return true;
    for (const house of houses) {
      const dx = x - house.x, dz = z - house.z;
      if (Math.abs(dx * house.cos - dz * house.sin) < house.width &&
          Math.abs(dx * house.sin + dz * house.cos) < house.depth) return true;
    }
    return false;
  }

  function spawn(point, yaw, inside) {
    let { x, z } = point;
    // Some aerial viewpoints end above water or solid scenery.
    if (solid(x, z, inside)) {
      search: for (let r = 0.2; r <= 8; r += 0.2) {
        for (let i = 0; i < 24; i++) {
          const angle = i * Math.PI / 12;
          const px = x + r * Math.sin(angle), pz = z + r * Math.cos(angle);
          if (!solid(px, pz, inside)) {
            x = px;
            z = pz;
            break search;
          }
        }
      }
    }
    position.set(x, ground(x, z), z);
    root.rotation.y = yaw + Math.PI;
    velocity.setScalar(0);
    height = lift = zoom = 0;
  }

  function update(dt, camera, look, input, inside, roof) {
    if (input.switchView) firstPerson = !firstPerson;
    const crouch = input.crouch && !height;
    const sprint = input.run && !crouch;
    const speed = (input.swimming ? 0.68 : inside ? 0.74 : 1.05) * (crouch ? 0.46 : sprint ? (input.boost ? 2.8 : 2.25) : 1);
    const scale = speed / Math.max(1, Math.hypot(input.x, input.forward));
    const sin = Math.sin(look.yaw), cos = Math.cos(look.yaw);
    const vx = (input.x * cos - input.forward * sin) * scale;
    const vz = (-input.forward * cos - input.x * sin) * scale;
    if (input.jump && !height && !crouch) lift = inside ? 1.24 : 2.06;
    const startX = position.x, startZ = position.z;
    // Substep against the existing world bounds so thin obstacles stop a sprint.
    for (let left = dt; left > 0; left -= 1 / 90) {
      const step = Math.min(left, 1 / 90);
      velocity.x = MathUtils.damp(velocity.x, vx, 17, step);
      velocity.z = MathUtils.damp(velocity.z, vz, 17, step);
      const x = position.x + velocity.x * step;
      const z = position.z + velocity.z * step;
      if (!solid(x, position.z, inside) && !parked(x, position.z)) position.x = x;
      if (!solid(position.x, z, inside) && !parked(position.x, z)) position.z = z;
      lift -= 6 * step;
      height = Math.max(0, height + lift * step);
      if (!height) lift = 0;
    }
    const dx = position.x - startX, dz = position.z - startZ;
    const distance = Math.hypot(dx, dz);
    if (distance > 0.0001) {
      const turn = Math.atan2(dx, dz) - root.rotation.y;
      root.rotation.y += Math.atan2(Math.sin(turn), Math.cos(turn)) * (1 - Math.exp(-18 * dt));
    }
    position.y = ground(position.x, position.z) + height;
    avatar.pose(dt, distance, sprint, height, crouch, input.swimming, input.seated);

    const pitch = firstPerson ? look.pitch : MathUtils.clamp(look.pitch, -1.12, 0.16);
    camera.rotation.set(pitch, look.yaw, 0, 'YXZ');
    backward.set(0, 0, 1).applyQuaternion(camera.quaternion);
    const target = firstPerson ? 0 : inside ? 1.18 : sprint && distance > 0.001 ? 1.78 : 1.44;
    zoom = MathUtils.damp(zoom, target, 7, dt);
    const eye = position.y + (firstPerson ? 0.49 : 0.32) - (crouch ? 0.092 : 0);
    focus.x = position.x;
    focus.z = position.z;
    focus.y = firstPerson || resetFocus ? eye : MathUtils.damp(focus.y, eye, 17, dt);
    resetFocus = false;
    // Retract the boom immediately at a wall, then ease out when clear.
    for (let d = 0.08; d <= zoom + 0.08; d += 0.08) {
      const x = focus.x + backward.x * d, z = focus.z + backward.z * d;
      const y = focus.y + backward.y * d;
      if ((!roof && solid(x, z, inside)) || y < ground(x, z) + 0.11 ||
          ((inside || input.inRoom || input.swimming) && y > ground(position.x, position.z) + (input.swimming ? .6 : .83))) {
        zoom = Math.max(0, d - 0.14);
        break;
      }
    }
    root.visible = !firstPerson && zoom > 0.32;
    camera.position.copy(focus).addScaledVector(backward, firstPerson ? 0 : zoom);
  }

  let closeView = false, rearFacing = false, followDistance = 0;
  function followCar(dt, car, camera, look, input, blocked) {
    if (input.switchView) closeView = !closeView;
    // Keep the current view at rest to avoid a camera flip during braking.
    if (Math.abs(car.speed) > 0.12) rearFacing = car.speed < 0;
    if (!look.active) {
      const turn = car.yaw + (rearFacing ? 0 : Math.PI) - look.targetYaw;
      look.targetYaw += Math.atan2(Math.sin(turn), Math.cos(turn)) * (1 - Math.exp(-6 * dt));
      look.targetPitch = MathUtils.damp(look.targetPitch, closeView ? -0.14 : -0.28, 4, dt);
    }
    camera.rotation.set(MathUtils.clamp(look.pitch, -0.95, 0.04), look.yaw, 0, 'YXZ');
    backward.set(0, 0, 1).applyQuaternion(camera.quaternion);
    const distance = (closeView ? 1.25 : 1.93) + Math.abs(car.speed) * 0.12;
    followDistance = MathUtils.damp(followDistance || distance, distance, 6, dt);
    focus.x = car.pos.x;
    focus.z = car.pos.z;
    focus.y = MathUtils.damp(focus.y, car.pos.y + (closeView ? 0.29 : 0.36), 16, dt);
    for (let d = 0.22; d < followDistance; d += 0.12) {
      const x = focus.x + backward.x * d, z = focus.z + backward.z * d;
      if (blocked(x, z) || focus.y + backward.y * d < ground(x, z) + 0.14) {
        followDistance = Math.max(0.2, d - 0.14);
        break;
      }
    }
    camera.position.copy(focus).addScaledVector(backward, followDistance);
  }

  return {
    position, spawn, update, solid, followCar,
    get grounded() { return height === 0; },
    hide() { root.visible = false; resetFocus = true; followDistance = 0; rearFacing = false; },
    dispose: avatar.dispose
  };
}
