import test from 'node:test';
import assert from 'node:assert/strict';
import { createRelationships, routineAt, RESIDENTS } from '../js/aiAgents.js';
import { Scene, PerspectiveCamera, Vector3 } from 'three';
import { TrafficSystem } from '../js/trafficSystem.js';
import { createEconomy, createStoryScene, createWelcomeMission, STUDIO, WELCOME } from '../js/worldActions.js';
import { createPlayer } from '../js/player/controller.js';

function setup(blocked = () => false) {
  const scene = new Scene();
  const camera = new PerspectiveCamera();
  const player = createPlayer(scene, () => 0, blocked, []);
  player.spawn(new Vector3(), 0, false);
  const look = { yaw: 0, pitch: -0.2 };
  function tick(count, input = {}) {
    for (let i = 0; i < count; i++) {
      player.update(1 / 60, camera, look, { x: 0, forward: 0, ...input }, false, false);
    }
  }
  return { player, camera, scene, look, tick };
}

test('orbit and view changes leave the player anchored', () => {
  const { player, camera, scene, tick, look } = setup();
  tick(60);
  assert.ok(camera.position.z > 1);
  look.yaw = Math.PI / 2;
  tick(60);
  assert.ok(camera.position.x > 1);
  assert.equal(player.position.length(), 0);
  tick(1, { switchView: true });
  assert.equal(scene.children[0].visible, false);
  assert.equal(camera.position.x, 0);
  player.dispose();
  assert.equal(scene.children.length, 0);
});

test('sprint slides along a wall and the camera retracts at obstacles', () => {
  const { player, camera, tick } = setup((x, z) => z < -0.3 || z > 0.7);
  tick(60);
  assert.ok(camera.position.z < 0.7);
  tick(60, { forward: 1, x: 1, run: true });
  assert.ok(player.position.z >= -0.3 && player.position.z < -0.25);
  assert.ok(player.position.x > 1.4);
});

test('jump lands without a double jump and crouching prevents launch', () => {
  const { player, tick } = setup();
  tick(20, { jump: true });
  assert.ok(player.position.y > 0.3 && player.position.y < 0.36);
  tick(25);
  assert.equal(player.position.y, 0);
  tick(1, { crouch: true, jump: true });
  assert.equal(player.position.y, 0);
});

test('diagonal movement is normalized and speed scales with stance', () => {
  function travel(input) {
    const { player, tick } = setup();
    tick(60, { forward: 1, ...input });
    const distance = player.position.length();
    player.dispose();
    return distance;
  }
  const walk = travel({});
  assert.ok(Math.abs(travel({ x: 1 }) - walk) < 1e-6);
  assert.ok(travel({ run: true }) > 2 * walk);
  assert.ok(travel({ crouch: true, run: true }) < 0.5 * walk);
});

test('spawn finds dry ground and aligns the player with the terrain', () => {
  const player = createPlayer(new Scene(), x => 2 + x, x => x < 0.25, []);
  player.spawn(new Vector3(0, 50, 0), 0, false);
  assert.ok(player.position.x >= 0.25);
  assert.equal(player.position.y, 2 + player.position.x);
  player.dispose();
});

function drivingSetup(groundAt = () => 0) {
  const traffic = new TrafficSystem({ aveX: 0, crossZ: -10, entryX: 4, gateZ: -8,
    leftArmPivot: new Scene(), rightArmPivot: new Scene(), groundAt });
  const group = new Scene();
  group.userData = { wheels: [new Scene()], wheelRadius: 0.068, taillightMat: {} };
  traffic.addDriveCar(group, 'Test', 0, -4);
  const car = traffic.cars[0];
  function drive(seconds, forward, x = 0, handbrake = false, fps = 60) {
    for (let i = 0; i < seconds * fps; i++) {
      traffic.drive(car, 1 / fps, { x, forward, handbrake }, () => false);
    }
  }
  return { traffic, car, drive };
}

test('hill hold, acceleration, braking and reverse', () => {
  const { car, drive } = drivingSetup((x, z) => -z * 0.1);
  drive(1, 0);
  assert.equal(car.speed, 0);
  drive(2, 1);
  assert.ok(car.speed > 1 && car.pos.z < -5);
  drive(2, 0, 0, true);
  assert.equal(Math.abs(car.speed), 0);
  drive(1, -1);
  assert.ok(car.speed < 0);
});

test('vehicle steering follows the same path at 30 and 60 fps', () => {
  const a = drivingSetup(), b = drivingSetup();
  a.drive(2, 1, 0.5, false, 30);
  b.drive(2, 1, 0.5, false, 60);
  assert.ok(a.car.pos.x > 0.2);
  assert.ok(a.car.pos.distanceTo(b.car.pos) < 0.01);
});

test('traffic detects the car, exits avoid obstacles and brake lights respond', () => {
  const { traffic, car, drive } = drivingSetup();
  assert.equal(traffic.nearbyCar(new Vector3(0.4, 0, -4)), car);
  assert.equal(traffic.exitPoint(car, () => true), null);
  assert.ok(traffic.exitPoint(car, x => x < 0).x > 0);
  assert.ok(traffic._get2DAheadGap({ pos: new Vector3(0, 0, -2), yaw: Math.PI, length: 0.7 }) < 2);
  traffic.addObstacle(0, -6, 0.2);
  drive(3, 1);
  assert.ok(car.pos.z > -6 && car.pos.z < -5);
  assert.equal(car.speed, 0);
  traffic.update(0.016);
  assert.ok(car.group.userData.taillightMat.emissiveIntensity > 4);
});

test('chase camera tracks reverse travel and respects manual orbit', () => {
  const { player, camera, look } = setup();
  const { car } = drivingSetup();
  player.hide();
  Object.assign(look, { targetYaw: 0, targetPitch: -0.28, active: true });
  car.speed = -1;
  const follow = () => player.followCar(1 / 60, car, camera, look, {}, () => false);
  follow();
  assert.equal(look.targetYaw, 0);
  look.active = false;
  for (let i = 0; i < 90; i++) {
    follow();
    look.yaw = look.targetYaw;
  }
  assert.ok(camera.position.z < car.pos.z);
  player.dispose();
});

test('welcome objectives are ordered, saved and reward ownership survives replay', () => {
  const store = { getItem() { return this.data ?? null; }, setItem(key, value) { this.data = value; } };
  const story = createWelcomeMission(store);
  const ember = { name: 'Ember', speed: 1 };
  story.start();
  assert.equal(story.advance(WELCOME[5], null, true), false);
  assert.equal(story.advance(WELCOME[0], null, false), false);
  assert.ok(story.advance(WELCOME[0], null, true));
  assert.ok(story.advance(WELCOME[1], null, true));
  assert.equal(story.advance(WELCOME[2], { name: 'Lagoon' }), false);
  assert.ok(story.advance(WELCOME[2], ember));
  story.pause();
  assert.equal(story.advance(WELCOME[3], ember), false);
  const restored = createWelcomeMission(store);
  restored.start();
  assert.equal(restored.objective.id, 'cross');
  assert.equal(restored.advance(WELCOME[4], ember), false);
  assert.ok(restored.advance(WELCOME[3], ember));
  assert.equal(restored.advance(WELCOME[4], ember), false);
  ember.speed = 0;
  assert.ok(restored.advance(WELCOME[4], ember));
  assert.equal(restored.advance(WELCOME[5], ember, true), false);
  assert.ok(restored.advance(WELCOME[5], null, true));
  assert.equal(restored.objective, null);
  const replay = createWelcomeMission(store);
  assert.ok(replay.earned && !replay.saved);
  replay.start(true);
  assert.ok(replay.earned && replay.index === 0);
});

test('story scenery initializes, gates the studio door and releases resources without storage', () => {
  const mission = createWelcomeMission(null);
  mission.start();
  assert.equal(mission.persistent, false);
  const scene = new Scene();
  const story = createStoryScene(scene, mission);
  story.update(1 / 60, 1, mission.objective, new Vector3());
  assert.ok(STUDIO.blocks(13.32, -19, false));
  assert.ok(!STUDIO.blocks(13.32, -19, true));
  assert.ok(STUDIO.blocks(14.7, -19, true));
  story.dispose();
  assert.equal(scene.children.length, 0);
});

test('residents have routines through midnight and change at the scheduled minute', () => {
  for (const name of Object.keys(RESIDENTS)) assert.equal(routineAt(name, 0)[0], 0);
  assert.equal(routineAt('Aisha', 6.49)[0], 0);
  assert.equal(routineAt('Aisha', 6.5)[1], 'Walking to work');
  assert.equal(routineAt('Aisha', 12)[1], 'Serving lunch');
  assert.equal(routineAt('Aisha', 21)[1], 'Home by the cottages');
});

test('each favor survives reload, requires the right recipient and earns trust once', () => {
  for (const [name, profile] of Object.entries(RESIDENTS)) {
    const storage = { getItem(key) { return this[key]; }, setItem(key, value) { this[key] = value; } };
    let social = createRelationships(storage);
    for (const action of ['hello', 'work', 'work', 'help', 'accept']) social.talk(name, action, 9);
    social = createRelationships(storage);
    social.talk(name, 'deliver', 10);
    social.talk(name, 'report', 10);
    assert.equal(social.relationship(name).favor, 'carrying');
    assert.equal(social.relationship(name).trust, 1);
    social.talk(profile.to, 'deliver', 11);
    social = createRelationships(storage);
    assert.equal(social.relationship(name).favor, 'delivered');
    for (let i = 0; i < 2; i++) social.talk(name, 'report', 12);
    assert.equal(social.relationship(name).trust, 3);
    assert.equal(social.talk(name, 'secret', 12).line, profile.friend);
    assert.deepEqual(createRelationships(storage).relationship(name), social.relationship(name));
  }
});

test('story and apology choices respect context even without browser storage', () => {
  const social = createRelationships(null);
  const talk = (action, witnessed = false) => social.talk('Maya', action, 14, witnessed);
  talk('echo');
  assert.equal(social.relationship('Maya').shared, false);
  talk('echo', true);
  talk('dismiss');
  assert.deepEqual(talk('hello').choices.map(c => c.id), ['sorry']);
  talk('sorry');
  assert.equal(social.relationship('Maya').trust, 1);
  assert.equal(social.persistent, false);
});

test('wallet imports prior progress once and persists purchases across replay', () => {
  const storage = { getItem(k) { return this[k]; }, setItem(k, v) { this[k] = v; } };
  const bank = createEconomy(storage);
  assert.equal(bank.reconcile(true, ['Maya', 'Maya', 'Kira']), 400);
  assert.equal(bank.buy('cafe'), true);
  assert.equal(bank.buy('parking'), false);
  assert.equal(bank.buy('coffee'), true);
  assert.equal(bank.drink(), true);
  assert.equal(bank.drink(), false);
  bank.toggleSound();
  const restored = createEconomy(storage);
  assert.equal(restored.reconcile(true, ['Kira', 'Maya']), 0);
  assert.equal(restored.state.credits, 35);
  assert.equal(restored.state.muted, true);
  assert.equal(restored.state.boostUntil, bank.state.boostUntil);
  assert.equal(restored.rank, 'Business Owner');
  assert.equal(restored.travel(99.5), 0);
  assert.equal(restored.travel(0.5), 50);
  assert.equal(restored.travel(900), 450);
  assert.equal(restored.buy('cafe'), false);
  assert.equal(restored.buy('parking'), true);
  assert.equal(restored.buy('parking'), false);
  restored.reconcile(true, ['Rohan', 'Aisha']);
  assert.equal(restored.rank, 'Nexora Legend');
});

test('wallet limits spending and inventory without storage', () => {
  const bank = createEconomy(null);
  assert.equal(bank.persistent, false);
  assert.equal(bank.buy('unknown'), false);
  assert.equal(bank.travel(300), 90);
  for (let i = 0; i < 9; i++) assert.equal(bank.buy('coffee'), true);
  assert.equal(bank.buy('coffee'), false);
  assert.equal(bank.state.credits, 55);
  assert.equal(bank.rank, 'Professional Driver');
});
