import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Model in metres, facing local +Z. Batch the tailoring on each rigid bone.
export function createAvatar() {
  const root = new T.Group();
  root.scale.setScalar(0.32);
  // A soft contact patch stays at the feet even between shadow-map updates.
  const disk = new T.CircleGeometry(0.54, 24);
  disk.rotateX(-Math.PI / 2);
  const fade = new T.BufferAttribute(new Float32Array(disk.attributes.position.count * 4), 4);
  for (let i = 0; i < fade.count; i++) fade.setXYZW(i, 0.025, 0.032, 0.06, i ? 0 : 0.55);
  disk.setAttribute('color', fade);
  const shadow = new T.Mesh(disk, new T.MeshBasicMaterial({
    transparent: true, vertexColors: true, depthWrite: false
  }));
  root.add(shadow);
  const cloth = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.79 });
  const ink = 0x172039, teal = 0x167476, coral = 0xff673c, cream = 0xffedcb;
  const skin = 0xb96943, hair = 0x241c2a, denim = 0x304165;
  const bones = new Map();
  function joint(parent, x, y, z = 0) {
    const bone = new T.Group();
    parent.add(bone);
    bone.position.set(x, y, z);
    bones.set(bone, []);
    return bone;
  }
  function part(bone, color, x, y, z, w, h, d, radius = 0.025, tilt = 0) {
    const g = new RoundedBoxGeometry(w, h, d, 1, radius);
    g.rotateZ(tilt).translate(x, y, z);
    const rgb = new T.Color(color);
    const colors = new T.BufferAttribute(new Float32Array(g.attributes.position.count * 3), 3);
    for (let i = 0; i < colors.count; i++) colors.setXYZ(i, rgb.r, rgb.g, rgb.b);
    g.setAttribute('color', colors);
    bones.get(bone).push(g);
  }

  const hips = joint(root, 0, 0.88);
  const chest = joint(hips, 0, 0.02);
  const head = joint(chest, 0, 0.53);
  part(hips, denim, 0, 0, 0, 0.35, 0.19, 0.235, 0.07);
  part(chest, teal, 0, 0.23, 0, 0.41, 0.51, 0.265, 0.085);
  part(chest, ink, 0, 0.035, 0, 0.396, 0.065, 0.26);
  part(chest, cream, 0, 0.25, 0.134, 0.014, 0.4, 0.012);
  part(chest, coral, 0, 0.46, -0.038, 0.414, 0.15, 0.34, 0.07);
  part(chest, ink, 0, 0.25, -0.16, 0.32, 0.39, 0.155, 0.06);
  part(chest, denim, 0, 0.19, -0.237, 0.28, 0.17, 0.055);
  part(chest, coral, 0, 0.237, -0.267, 0.24, 0.022, 0.012);
  part(chest, cream, 0, 0.355, -0.24, 0.082, 0.082, 0.015, 0.01, Math.PI / 4);
  part(head, skin, 0, 0.145, 0, 0.292, 0.33, 0.286, 0.103);
  part(head, hair, 0, 0.245, -0.036, 0.326, 0.225, 0.32, 0.09);
  part(head, hair, -0.026, 0.296, 0.092, 0.315, 0.121, 0.155, 0.055, 0.2);
  const mouth=joint(head,0,.064,.143);
  part(mouth,0x673434,0,0,0,.068,.012,.008);
  const limbs = [-1, 1].map(side => {
    part(head, skin, side * 0.148, 0.121, 0, 0.048, 0.08, 0.055);
    part(head, ink, side * 0.066, 0.15, 0.141, 0.032, 0.05, 0.014);
    part(head, cream, side * 0.066, 0.16, 0.149, 0.012, 0.012, 0.006);
    part(head, hair, side * 0.068, 0.198, 0.14, 0.066, 0.016, 0.014, 0.005, side * 0.1);
    part(chest, ink, side * 0.145, 0.34, 0.115, 0.051, 0.255, 0.052);
    const arm = joint(chest, side * 0.25, 0.4);
    const elbow = joint(arm, 0, -0.28);
    part(arm, teal, 0, -0.112, 0, 0.145, 0.355, 0.17, 0.065);
    part(arm, cream, 0, -0.158, 0, 0.15, 0.052, 0.175);
    part(elbow, teal, 0, -0.102, 0, 0.127, 0.275, 0.142, 0.05);
    part(elbow, coral, 0, -0.21, 0, 0.132, 0.06, 0.145);
    part(elbow, skin, 0, -0.292, 0, 0.105, 0.15, 0.117, 0.05);
    const thigh = joint(hips, side * 0.097, 0);
    const knee = joint(thigh, 0, -0.395);
    const ankle = joint(knee, 0, -0.37);
    part(thigh, denim, 0, -0.19, 0, 0.179, 0.495, 0.213, 0.07);
    part(thigh, ink, side * 0.084, -0.236, 0, 0.035, 0.16, 0.15);
    part(knee, denim, 0, -0.165, 0, 0.157, 0.435, 0.171, 0.055);
    part(ankle, coral, 0, -0.02, 0.041, 0.165, 0.14, 0.26, 0.055);
    part(ankle, cream, 0, -0.09, 0.05, 0.174, 0.05, 0.282);
    return { side, arm, elbow, thigh, knee, ankle };
  });

  for (const [bone, parts] of bones) {
    const mesh = new T.Mesh(mergeGeometries(parts), cloth);
    mesh.castShadow = true;
    bone.add(mesh);
    parts.forEach(g => g.dispose());
  }
  bones.clear();

  let time = 0, stride = 0, gait = 0, tuck = 0, duck = 0;
  function pose(dt, distance, running, height, crouched, swimming = false, seated = false, motion) {
    const airborne = height > 0;
    shadow.position.y = (0.012 - height) / root.scale.y;
    shadow.material.opacity = 1 / (1 + height * 5);
    time += dt;
    const blend = 1 - Math.exp(-16 * dt);
    gait += (Math.min(1, distance / Math.max(dt, 0.001) / 0.72) - gait) * blend;
    tuck += (Number(airborne) - tuck) * blend;
    duck += (Number(crouched) - duck) * blend;
    stride += distance * (running ? 7 : 11);
    const swing = gait * (1 - tuck);
    const breath = Math.sin(time * 2.6);
    hips.position.y = 0.88 - duck * 0.244 + 0.008 * breath + swing * 0.046 * Math.cos(2 * stride);
    chest.rotation.x = 0.035 + duck * 0.42 + swing * (running ? 0.24 : 0.09);
    chest.rotation.y = Math.sin(stride) * swing * 0.14;
    head.rotation.x = -chest.rotation.x * 0.75 + breath * 0.02;
    head.rotation.y = Math.sin(time * 1.1) * 0.12 * (1 - gait);
    mouth.scale.y = motion === 'speak' ? 1 + 1.7*Math.abs(Math.sin(time*13)) : 1;
    if (motion === 'speak') head.rotation.x += .08*Math.sin(time*4);
    shadow.visible = !swimming;
    for (const { side, arm, elbow, thigh, knee, ankle } of limbs) {
      const arc = side * Math.sin(stride) * swing;
      const bend = Math.max(0, side * Math.cos(stride)) * swing;
      thigh.rotation.x = -arc * (running ? 0.89 : 0.59) - duck * 0.87 - tuck * (0.6 + side * 0.35);
      knee.rotation.x = bend * (running ? 1.32 : 0.74) + duck * 1.64 + tuck * 0.98;
      ankle.rotation.x = -(thigh.rotation.x + knee.rotation.x) * 0.78;
      arm.rotation.x = arc * 0.79 + tuck * side * 0.85 + breath * 0.033;
      arm.rotation.z = side * (0.095 + tuck * 0.65);
      if (swimming || seated) {
        const stroke = Math.sin(time*5)*side;
        thigh.rotation.x = seated ? -1.53 : .44 + stroke*.31;
        knee.rotation.x = seated ? 1.53 : .35;
        ankle.rotation.x = 0;
        chest.rotation.x = seated ? .08 : .65;
        hips.position.y = seated ? .64 : .93;
        head.rotation.x = -chest.rotation.x;
        arm.rotation.z = side*(seated ? .18 : 1.05);
        arm.rotation.x = seated ? -.61 : stroke;
      }

      if (motion === 'climb') {
        const reach = side*Math.sin(time*9);
        arm.rotation.x = -2.36 + reach*.6;
        thigh.rotation.x = -.74 - reach*.55;
        knee.rotation.x = .8 + reach*.5;
        chest.rotation.x = .24;
      } else if (motion === 'vault') {
        chest.rotation.x = .72;
        arm.rotation.x = -.8;
        thigh.rotation.x = -1.33;
      }
      elbow.rotation.x = -0.19 - swing * (running ? 1.03 : 0.32) - tuck * 0.45;
    }
  }
  return { root, pose, dispose() {
    root.removeFromParent();
    root.traverse(obj => obj.geometry?.dispose());
    shadow.material.dispose();
    cloth.dispose();
  }};
}
