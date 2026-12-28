import { createSouth, createSouthState, southRegion, southCarBlocked, depth, stops } from './south.js';
import { profiles, saveMenu } from './profiles.js';
import { createQuay, quayY, quayBlocked, archiveBlocked, archiveAction } from './quay.js';
import { createPad, createPlayer } from './player/controller.js';
import { showMap, createWallet, createEffects, createPlayerInput, createJournal, createCitizenPanel } from './player/input.js';
import { createPerformanceMonitor } from "./performance.ts";
import * as THREE from 'three';
import { createStudioScene, frameWordForViewport } from './sceneSetup.js';

import { createJellyLetterMaterial } from './jellyMaterial.js';
import { JellyPhysicsSystem } from './jellyPhysics.js';
import { evalIslandElevation, evalEarthCurvatureY, ISLAND_CENTER, TOWN_CENTER } from './islandSurface.js';
import { HERO_X, HERO_Z, ENTRY_X, AVE_X, CROSS_Z, HERO_BOUNDS } from './modernCity.js';
import { createDispatch, createRelay, createEcho, createEconomy, createWorldActions, createStoryScene, createWelcomeMission, streetHeight, WELCOME, STUDIO } from './worldActions.js';
import { A2ARegistry } from './a2aRegistry.js';
import { createAICitizensSystem, createRelationships, RESIDENTS, clockText } from './aiAgents.js';

async function prepareTitle(word,compact) {
  let worker,watchdog;
  try {
    worker = new Worker(new URL('./title.worker.js', import.meta.url), {type:'module'});
    const data = await new Promise((resolve,reject) => {
      worker.onmessage = event => resolve(event.data);
      worker.onerror = reject;
      worker.onmessageerror = reject;
      watchdog=setTimeout(()=>resolve(null),10000);
      worker.postMessage({word,compact});
    });
    if (data) {
      const geometries = new Map();
      for (const [char,{position,normal,index}] of data.glyphs) {
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position',new THREE.BufferAttribute(position,3));
        geometry.setAttribute('normal',new THREE.BufferAttribute(normal,3));
        geometry.setIndex(new THREE.BufferAttribute(index,1));
        geometry.computeBoundingBox();
        geometries.set(char,geometry);
      }
      for (const item of data.result.letters) item.geometry = geometries.get(item.char);
      return data.result;
    }
  } catch { /* Workers may be disabled by the host. */ }
  finally { clearTimeout(watchdog); worker?.terminate(); }
  const {buildJellyWordGeometries} = await import('./jellyGeometry.js');
  return buildJellyWordGeometries(word,compact);
}

async function init() {
  const began = performance.now();
  const container = document.getElementById('canvas-container');
  const loadingOverlay = document.getElementById('loading-overlay');
  const returnSkyBtn = document.getElementById('return-sky-btn');
  const exitBuildingBtn = document.getElementById('exit-building-btn');
  const dayNightBtn = document.getElementById('day-night-btn');
  const worldDirBtn = document.getElementById('world-dir-btn');
  const worldDirMenu = document.getElementById('world-dir-menu');
  const autoCycleBtn = document.getElementById('auto-cycle-btn');
  const proximityPrompt = document.getElementById('proximity-prompt');

  const compact = matchMedia('(max-width: 760px)').matches;
  const title = prepareTitle('SUDHANSHU',compact);
  const progress = async label => {
    loadingOverlay.querySelector('span').textContent = label;
    if (globalThis.scheduler?.yield) await globalThis.scheduler.yield();
    else await new Promise(resolve => setTimeout(resolve, 0));
  };
  await progress('Preparing graphics…');
  const {
    renderer, software, renderFrame,
    setWorldDetail,
    scene,
    camera,
    controls,
    islandMesh,
    cityGroup,
    trafficSystem,
    villageTargets,
    toggleVillageDetails,
    updateSky,
    dispose: disposeScene,
  } = await createStudioScene(container,progress);
  loadingOverlay.querySelector('span').textContent='Preparing the skyline…';
  const wordGroup = new THREE.Group();
  scene.add(wordGroup);

  const { letters, totalWidth, maxHeight } = await title;

  const letterMeshes = letters.map((item) => {
    const material = createJellyLetterMaterial(item.height * 0.5);
    const mesh = new THREE.Mesh(item.geometry, material);
    mesh.position.set(item.x, 0, 0);
    mesh.castShadow = true;
    mesh.receiveShadow = false;
    mesh.userData.letterIndex = item.index;
    wordGroup.add(mesh);
    return mesh;
  });

  const physics = new JellyPhysicsSystem(letterMeshes);

  // Initial responsive camera framing
  camera.position.set(0, 1.15, 13.5);
  frameWordForViewport(camera, controls, totalWidth, maxHeight);

  // Hide loading overlay smoothly once geometry & shaders are ready
  loadingOverlay.querySelector('span').textContent='Rendering the first frame…';

  // Camera landing / sky-return / building-entry / first-person ground-look state
  camera.rotation.order = 'YXZ';
  let isLanded = false;
  let isInsideBuilding = false;
  let isOnRooftop = false;
  const savedSkyPose = {
    position: new THREE.Vector3(),
    target: new THREE.Vector3(),
  };
  const groundLook = {
    yaw: 0,
    pitch: 0,
    targetYaw: 0,
    targetPitch: 0,
    active: false,
    pointerId: null,
    lastX: 0,
    lastY: 0,
  };
  const lookDirScratch = new THREE.Vector3();
  const syncControlsTargetFromLook = () => {
    camera.getWorldDirection(lookDirScratch);
    controls.target.copy(camera.position).addScaledVector(lookDirScratch, 4.0);
  };
  const camTransition = {
    active: false,
    elapsed: 0,
    duration: 1.85,
    mode: 'land', // 'land' | 'sky' | 'enter' | 'exit'
    startPos: new THREE.Vector3(),
    endPos: new THREE.Vector3(),
    startTarget: new THREE.Vector3(),
    endTarget: new THREE.Vector3(),
    arcHeight: 0,
  };

  function setLandedUI(landed) {
    isLanded = landed;
    if (returnSkyBtn) {
      returnSkyBtn.classList.toggle('visible', landed);
    }
  }

  function setInsideUI(inside) {
    isInsideBuilding = inside;
    if (exitBuildingBtn) {
      exitBuildingBtn.innerHTML = isOnRooftop ? '&#x2193; Lobby (Elevator)' : '&#x2190; Exit Building';
      exitBuildingBtn.classList.toggle('visible', inside || isOnRooftop);
    }
  }

  function setRooftopUI(onRooftop) {
    isOnRooftop = onRooftop;
    if (exitBuildingBtn) {
      exitBuildingBtn.innerHTML = onRooftop ? '&#x2193; Lobby (Elevator)' : '&#x2190; Exit Building';
      exitBuildingBtn.classList.toggle('visible', onRooftop || isInsideBuilding);
    }
  }

  function startElevatorToRooftopTransition() {
    if (!isLanded && !camTransition.active) {
      savedSkyPose.position.copy(camera.position);
      savedSkyPose.target.copy(controls.target);
    } else if (isLanded) {
      syncControlsTargetFromLook();
    }

    const terraceBaseY = evalEarthCurvatureY(HERO_X, -12.6) + evalIslandElevation(HERO_X, -12.6) + 0.40;
    const roofPos = new THREE.Vector3(HERO_X, terraceBaseY + 5.18, HERO_Z + 0.72);
    const roofTarget = new THREE.Vector3(HERO_X - 1.5, terraceBaseY + 3.65, HERO_Z + 8.5);

    camTransition.active = true;
    camTransition.elapsed = 0;
    camTransition.duration = 1.65;
    camTransition.mode = 'rooftop';
    camTransition.startPos.copy(camera.position);
    camTransition.endPos.copy(roofPos);
    camTransition.startTarget.copy(controls.target);
    camTransition.endTarget.copy(roofTarget);
    camTransition.arcHeight = 0.45;

    setInsideUI(false);
    controls.enabled = false;
  }

  function startLandingTransition(hitPoint) {
    if (!isLanded && !camTransition.active) {
      savedSkyPose.position.copy(camera.position);
      savedSkyPose.target.copy(controls.target);
    } else if (isLanded) {
      syncControlsTargetFromLook();
    }

    // Orient landing view along the coastline toward the bay & sunlit ocean horizon
    const outward = new THREE.Vector3(
      hitPoint.x - ISLAND_CENTER.x,
      0,
      hitPoint.z - ISLAND_CENTER.y
    );
    if (outward.lengthSq() < 0.01) {
      outward.set(0.6, 0, 0.8);
    } else {
      outward.normalize();
    }
    const tangent = new THREE.Vector3(-outward.z, 0, outward.x);
    const camForward = new THREE.Vector3(
      hitPoint.x - camera.position.x,
      0,
      hitPoint.z - camera.position.z
    ).normalize();
    if (tangent.dot(camForward) < 0) tangent.negate();

    const viewDir = tangent.multiplyScalar(0.72).addScaledVector(outward, 0.36).normalize();
    let landTarget;
    let landPos;

    if (hitPoint.x > -4.6 && hitPoint.x < 9.8 && hitPoint.z > -22.5 && hitPoint.z < -2.4) {
      // Dedicated elevated 3/4 Hero Building, Entry Path & West Parking Area framing
      const focusY = evalEarthCurvatureY(HERO_X, -13.5) + evalIslandElevation(HERO_X, -13.5);
      const vantageY = evalEarthCurvatureY(HERO_X + 2.95, -2.25) + evalIslandElevation(HERO_X + 2.95, -2.25);
      landTarget = new THREE.Vector3(HERO_X - 0.35, focusY + 1.45, -13.4);
      landPos = new THREE.Vector3(HERO_X + 2.95, vantageY + 3.35, -2.15);
    } else {
      if (hitPoint.x >= 9.8 && hitPoint.z > -24 && hitPoint.z < -2) {
        // Frame the Main Avenue perspective cleanly when landing along the East Boulevard
        viewDir.set(-0.20, 0, -0.98).normalize();
      }
      landTarget = new THREE.Vector3(
        hitPoint.x + viewDir.x * 2.2,
        hitPoint.y + 0.85,
        hitPoint.z + viewDir.z * 2.2
      );
      landPos = new THREE.Vector3(
        hitPoint.x - viewDir.x * 3.6,
        hitPoint.y + 2.05,
        hitPoint.z - viewDir.z * 3.6
      );
    }

    camTransition.active = true;
    camTransition.elapsed = 0;
    camTransition.duration = isLanded ? 1.15 : 1.85;
    camTransition.mode = 'land';
    camTransition.startPos.copy(camera.position);
    camTransition.endPos.copy(landPos);
    camTransition.startTarget.copy(controls.target);
    camTransition.endTarget.copy(landTarget);
    camTransition.arcHeight = isLanded ? 1.2 : 2.8;

    setInsideUI(false);
    controls.enabled = false;
  }

  function startEnterBuildingTransition() {
    if (!isLanded && !camTransition.active) {
      savedSkyPose.position.copy(camera.position);
      savedSkyPose.target.copy(controls.target);
    } else if (isLanded) {
      syncControlsTargetFromLook();
    }

    const lobbyFloorY = evalEarthCurvatureY(HERO_X, -12.6) + evalIslandElevation(HERO_X, -12.6) + 0.40;
    const insidePos = new THREE.Vector3(HERO_X + 0.20, lobbyFloorY + 0.46, HERO_Z + 1.18);
    const insideTarget = new THREE.Vector3(HERO_X - 0.48, lobbyFloorY + 0.44, HERO_Z - 0.45);

    camTransition.active = true;
    camTransition.elapsed = 0;
    camTransition.duration = isLanded ? 1.45 : 2.15;
    camTransition.mode = 'enter';
    camTransition.startPos.copy(camera.position);
    camTransition.endPos.copy(insidePos);
    camTransition.startTarget.copy(controls.target);
    camTransition.endTarget.copy(insideTarget);
    camTransition.arcHeight = isLanded ? 0.18 : 2.2;

    controls.enabled = false;
  }

  function startExitBuildingTransition() {
    if (!isInsideBuilding && !camTransition.active) return;
    if (isLanded) syncControlsTargetFromLook();

    const focusY = evalEarthCurvatureY(HERO_X, -13.5) + evalIslandElevation(HERO_X, -13.5);
    const vantageY = evalEarthCurvatureY(HERO_X + 2.95, -2.25) + evalIslandElevation(HERO_X + 2.95, -2.25);

    camTransition.active = true;
    camTransition.elapsed = 0;
    camTransition.duration = 1.45;
    camTransition.mode = 'exit';
    camTransition.startPos.copy(camera.position);
    camTransition.endPos.set(HERO_X + 2.95, vantageY + 3.25, -2.25);
    camTransition.startTarget.copy(controls.target);
    camTransition.endTarget.set(HERO_X + 0.05, focusY + 1.50, -13.5);
    camTransition.arcHeight = 0.22;

    setInsideUI(false);
    controls.enabled = false;
  }

  function startReturnToSky() {
    if (!isLanded && !camTransition.active) return;
    if (isLanded) syncControlsTargetFromLook();

    camTransition.active = true;
    camTransition.elapsed = 0;
    camTransition.duration = 1.65;
    camTransition.mode = 'sky';
    camTransition.startPos.copy(camera.position);
    camTransition.endPos.copy(savedSkyPose.position);
    camTransition.startTarget.copy(controls.target);
    camTransition.endTarget.copy(savedSkyPose.target);
    camTransition.arcHeight = 2.4;

    controls.enabled = false;
    setInsideUI(false);
    setLandedUI(false);
  }

  // Raycaster for double-click / double-tap jelly & island landing interaction
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();

  function triggerFromClientCoords(clientX, clientY) {
    if (driving) return;
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;

    raycaster.setFromCamera(pointer, camera);
    const letterHits = raycaster.intersectObjects(letterMeshes, false);

    if (letterHits.length > 0) {
      const hit = letterHits[0];
      const hitIndex = hit.object.userData.letterIndex;
      const localPoint = hit.object.worldToLocal(hit.point.clone());
      const localNormal = hit.face ? hit.face.normal.clone().normalize() : null;
      physics.triggerCapillaryWave(hitIndex, localPoint, localNormal);
      return;
    }

    const targets = [];
    if (islandMesh) targets.push(islandMesh);
    if (cityGroup) targets.push(cityGroup);
    if (villageTargets) targets.push(...villageTargets);
    if (targets.length > 0) {
      const landHits = raycaster.intersectObjects(targets, true);
      if (landHits.length > 0) {
        const hit = landHits[0];
        if (hit.object.userData && hit.object.userData.isElevator) {
          startElevatorToRooftopTransition();
          return;
        }
        if (hit.object.userData && hit.object.userData.isReceptionDesk) {
          if (worldDirMenu) {
            const next = !worldDirMenu.classList.contains('visible');
            worldDirMenu.classList.toggle('visible', next);
            if (worldDirBtn) worldDirBtn.setAttribute('aria-expanded', String(next));
          }
          return;
        }
        if (hit.object.userData && hit.object.userData.isEntryGate) {
          startEnterBuildingTransition();
          return;
        }
        if (hit.object.userData && hit.object.userData.villageInteract) {
          const info = hit.object.userData.villageInteract;
          if (toggleVillageDetails) toggleVillageDetails(info);
          if (!isLanded && !camTransition.active) {
            savedSkyPose.position.copy(camera.position);
            savedSkyPose.target.copy(controls.target);
          } else if (isLanded) {
            syncControlsTargetFromLook();
          }
          const vTarget = new THREE.Vector3(info.x, info.y + 0.55, info.z);
          const vPos = new THREE.Vector3(info.x + 2.6, info.y + 1.65, info.z + 3.2);
          camTransition.active = true;
          camTransition.elapsed = 0;
          camTransition.duration = isLanded ? 1.15 : 1.75;
          camTransition.mode = 'land';
          camTransition.startPos.copy(camera.position);
          camTransition.endPos.copy(vPos);
          camTransition.startTarget.copy(controls.target);
          camTransition.endTarget.copy(vTarget);
          camTransition.arcHeight = isLanded ? 0.65 : 2.2;
          setInsideUI(false);
          setRooftopUI(false);
          controls.enabled = false;
          return;
        }
        const elev = evalIslandElevation(hit.point.x, hit.point.z);
        // Only land on dry land / beach / hills / city buildings above sea level
        if (elev > 0.06) {
          startLandingTransition(hit.point);
        }
      }
    }
  }

  // Desktop double-click
  const onDoubleClick = (event) => {
    triggerFromClientCoords(event.clientX, event.clientY);
  };
  renderer.domElement.addEventListener('dblclick', onDoubleClick);

  // Shared orbit and first-person look input
  const onLookPointerDown = (event) => {
    if (!isLanded || camTransition.active) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    groundLook.active = true;
    groundLook.pointerId = event.pointerId;
    groundLook.lastX = event.clientX;
    groundLook.lastY = event.clientY;
  };
  const onLookPointerMove = (event) => {
    if (!groundLook.active || event.pointerId !== groundLook.pointerId || !isLanded || camTransition.active) return;
    const dx = event.clientX - groundLook.lastX;
    const dy = event.clientY - groundLook.lastY;
    groundLook.lastX = event.clientX;
    groundLook.lastY = event.clientY;
    const sens = event.pointerType === 'touch' ? 0.0052 : 0.0040;
    groundLook.targetYaw -= dx * sens * input.sensitivity;
    groundLook.targetPitch = THREE.MathUtils.clamp(groundLook.targetPitch - dy * sens * input.sensitivity * 0.85, -1.15, 1.25);
  };
  const onLookPointerEnd = (event) => {
    if (event.pointerId === groundLook.pointerId) {
      groundLook.active = false;
      groundLook.pointerId = null;
    }
  };
  renderer.domElement.addEventListener('pointerdown', onLookPointerDown);
  window.addEventListener('pointermove', onLookPointerMove);
  window.addEventListener('pointerup', onLookPointerEnd);
  window.addEventListener('pointercancel', onLookPointerEnd);

  // Mobile / touch double-tap support
  let lastTapTime = 0;
  let lastTapX = 0;
  let lastTapY = 0;
  const onPointerUp = (event) => {
    if (event.pointerType !== 'touch') return;
    const now = performance.now();
    const dx = event.clientX - lastTapX;
    const dy = event.clientY - lastTapY;
    if (now - lastTapTime < 320 && dx * dx + dy * dy < 900) {
      triggerFromClientCoords(event.clientX, event.clientY);
      lastTapTime = 0;
    } else {
      lastTapTime = now;
      lastTapX = event.clientX;
      lastTapY = event.clientY;
    }
  };
  renderer.domElement.addEventListener('pointerup', onPointerUp);

  // Day <-> Night cycle & optional continuous Time-of-Day orbit state
  let isNight = false;
  let nightMix = 0;
  let targetNightMix = 0;
  let isAutoCycle = false;
  let solarAngle = Math.PI / 4;

  function setAutoCycleUI(active) {
    isAutoCycle = active;
    if (autoCycleBtn) {
      autoCycleBtn.classList.toggle('active', active);
      autoCycleBtn.setAttribute('aria-pressed', String(active));
    }
  }

  function toggleDayNight() {
    setAutoCycleUI(false);
    isNight = !isNight;
    solarAngle = isNight ? 5 * Math.PI / 4 : Math.PI / 4;
    targetNightMix = isNight ? 1 : 0;
    if (dayNightBtn) {
      dayNightBtn.innerHTML = isNight ? '&#x2600;&#xFE0F; Day' : '&#x1F319; Night';
    }
  }

  const onAutoCycleClick = () => {
    const next = !isAutoCycle;

    setAutoCycleUI(next);
  };
  if (autoCycleBtn) {
    autoCycleBtn.addEventListener('click', onAutoCycleClick);
  }

  // Return-to-sky button, Exit-building button, Day/Night toggle & keyboard/walking controls
  const keysDown = new Set();
  let backingStore;
  try { backingStore = window.localStorage; } catch { /* Private browsing */ }
  const storyStorage = profiles(backingStore);
  const mission = createWelcomeMission(storyStorage);
  const south = createSouthState(storyStorage);
  let meridian, detailLevel = 1, localAction;
  const fogColor = new THREE.Color();
  let below = false, archivePrompt = '';
  const quay = createQuay(scene, matchMedia('(pointer: coarse)').matches);
  let nearEntryTrigger = false;
  let nearGateTrigger = false;

  const getWalkableGroundY = (x, z, rooftop = isOnRooftop) => {
    if (southRegion(x,z)) return south.ground(x,z);
    if (x < -41) return below ? quayY-1.5 : quayY;
    const patioBaseY = evalEarthCurvatureY(HERO_X, -12.6) + evalIslandElevation(HERO_X, -12.6) + 0.04;
    const terraceY = patioBaseY + 0.36;

    if (rooftop) {
      return terraceY + 4.82;
    }

    if (STUDIO.contains(x, z)) return STUDIO.y;
    // Inside Grand Lobby or on Raised Lobby Terrace
    if (
      x >= HERO_BOUNDS.lobbyFloor.minX &&
      x <= HERO_BOUNDS.lobbyFloor.maxX &&
      z >= HERO_BOUNDS.lobbyFloor.minZ &&
      z <= HERO_BOUNDS.lobbyFloor.maxZ
    ) {
      return terraceY;
    }
    // Concrete Front Staircase (HERO_X + 0.52, width 1.72, z in [-15.65, -14.60])
    if (x >= HERO_X - 0.35 && x <= HERO_X + 1.40 && z >= -15.65 && z <= -14.55) {
      const t = Math.max(0, Math.min(1, (-14.55 - z) / 1.10));
      return patioBaseY + t * 0.36;
    }
    // Parallel ADA Wheelchair Ramp (x in [HERO_X - 1.90, HERO_X - 0.35], z in [-15.20, -14.42])
    if (x >= HERO_X - 1.90 && x <= HERO_X - 0.35 && z >= -15.22 && z <= -14.40) {
      const t = Math.max(0, Math.min(1, (x - (HERO_X - 1.90)) / 1.55));
      return patioBaseY + t * 0.36;
    }
    // Flagstone Entry Courtyard
    if (
      x >= HERO_BOUNDS.courtyard.minX &&
      x <= HERO_BOUNDS.courtyard.maxX &&
      z >= HERO_BOUNDS.courtyard.minZ &&
      z <= HERO_BOUNDS.courtyard.maxZ
    ) {
      return patioBaseY;
    }
    return streetHeight(x, z);
  };

  const isBlockedPosition = (x, z, inside, rooftop = isOnRooftop) => {
    if (rooftop) {
      return (
        x < HERO_BOUNDS.rooftop.minX ||
        x > HERO_BOUNDS.rooftop.maxX ||
        z < HERO_BOUNDS.rooftop.minZ ||
        z > HERO_BOUNDS.rooftop.maxZ
      );
    }
    if (inside) {
      // Keep inside Grand Lobby bounds & outside reception desk
      if (x < HERO_BOUNDS.lobbyWalk.minX || x > HERO_BOUNDS.lobbyWalk.maxX || z < HERO_BOUNDS.lobbyWalk.minZ) return true;
      if (z > HERO_BOUNDS.lobbyWalk.frontZ && (x < HERO_X - 0.65 || x > HERO_X + 0.65)) return true;
      if (x > HERO_X - 0.72 && x < HERO_X + 0.72 && z > -17.98 && z < -17.32) return true;
      return false;
    }
    if (southRegion(x,z)) return south.blocked(x,z);
    if (x < -41) return below ? archiveBlocked(x,z) : quayBlocked(x, z);
    if (STUDIO.blocks(x, z, mission.earned)) return true;
    // Water boundary: keep on dry island/coastline
    if (evalIslandElevation(x, z) < 0.08) return true;

    // Hero Civic Building exterior walls (allow walking straight through revolving doorway!)
    const inDoorway = x >= HERO_X - 0.60 && x <= HERO_X + 0.60;
    if (!inDoorway && x >= 1.05 && x <= 8.25 && z >= -18.95 && z <= -15.72) return true;
    if (x >= 1.05 && x <= 8.25 && z >= -18.95 && z <= -18.45) return true;

    // Left & Right Raised Stone Planters
    if (
      x >= HERO_BOUNDS.leftPlanter.minX &&
      x <= HERO_BOUNDS.leftPlanter.maxX &&
      z >= HERO_BOUNDS.leftPlanter.minZ &&
      z <= HERO_BOUNDS.leftPlanter.maxZ
    )
      return true;
    if (
      x >= HERO_BOUNDS.rightPlanter.minX &&
      x <= HERO_BOUNDS.rightPlanter.maxX &&
      z >= HERO_BOUNDS.rightPlanter.minZ &&
      z <= HERO_BOUNDS.rightPlanter.maxZ
    )
      return true;

    // Security Guard Booth & Center Median Island
    if (Math.abs(x - ENTRY_X) < 0.56 && Math.abs(z - (HERO_Z + 8.65)) < 1.15) return true;

    // Stone-Pier Wrought-Iron Fences
    if (z >= -8.55 && z <= -8.02) {
      if ((x >= 0.10 && x <= 2.90) || (x >= 6.40 && x <= 9.05)) return true;
    }
    return false;
  };

  // Retain saved world structures. Only scripted routines run in this build.
  const worldActions = createWorldActions(scene, { villageTargets });
  const social = createRelationships(storyStorage);
  const aiCitizens = createAICitizensSystem({
    scene, worldActions,
    registry: new A2ARegistry(),
    getGroundY: (x, z) => getWalkableGroundY(x, z, false),
    isBlockedPosition: (x, z) => isBlockedPosition(x, z, false, false),
    bubblesContainer: document.getElementById('ai-bubbles-layer')
  });
  let nearCitizen = null;
  let visiting = null;
  let hour = 9;
  const people = createCitizenPanel({
    citizens: aiCitizens.citizens, profiles: RESIDENTS, social, clockText,
    visit(c) {
      if (camTransition.active || blackoutAt !== null) return;
      onBlur();
      journal.open(false);
      closeWorldDir();
      visiting = c;
      aiCitizens.meet(c, player.position);
      storyLanding(c.pos.x - 0.58, c.pos.z + 0.82);
      camTransition.endTarget.set(c.pos.x - 0.58, c.pos.y + 0.43, c.pos.z);
    },
    speak(c, action) {
      if (action === 'hello') {
        onBlur();
        journal.open(false);
        aiCitizens.meet(c, player.position);
      }
      const reply = social.talk(c.name, action, hour, mission.earned);
      if (action === 'report' && settle()) reply.line += ' (+75 Cr)';
      return reply;
    },
    endTalk() {
      aiCitizens.meet(null);
      onBlur();
    }
  });

  function updateNeighbors() {
    nearCitizen = null;
    if (camTransition.active || driving || !isLanded || isOnRooftop || isInsideBuilding || blackoutAt !== null) {
      if (people.talking) people.close();
      return;
    }
    if (!player.grounded || storyUse || people.open) return;
    let closest = 1.12;
    for (const c of aiCitizens.citizens) {
      const distance = player.position.distanceTo(c.pos);
      if (distance < closest) {
        closest = distance;
        nearCitizen = c;
      }
    }
    if (nearCitizen) {
      proximityPrompt.textContent = (touchControls.matches ? 'Use' : 'E') + ' · Talk to ' + nearCitizen.name;
      proximityPrompt.classList.add('visible');
    }
  }

  const player = createPlayer(scene, getWalkableGroundY, isBlockedPosition, villageTargets.slice(1),
    (x, z) => !isOnRooftop && trafficSystem.cars.some(car => car.contains(x, z, 0.08)));
  let driving = null;
  let driveMessage = '';
  const input = createPlayerInput(keysDown, interact, toggleCar);
  const roadBlocked = (x, z) => southRegion(x,z) ? southCarBlocked(x,z) : player.solid(x, z, false) ||
    (x > 1.05 && x < 8.25 && z > -18.95 && z < -15.72) ||
    (z < -20.75 && z > -24 && ((x > 4 && x < 9.6) || (x > 11 && x < 13.3))) ||
    STUDIO.contains(x, z) || trafficSystem.hitsScenery(x, z);

  const storyScene = createStoryScene(scene, mission);
  const relay = createRelay();
  const dispatch = createDispatch();
  const echo = createEcho(storyStorage);
  const sceneCaption = document.createElement('dialog');
  sceneCaption.id = 'echo-scene';
  sceneCaption.innerHTML = '<p role="status"></p><button type="button">Skip</button>';
  document.body.append(sceneCaption);
  let rooftopShot = null;
  sceneCaption.querySelector('button').onclick = () => sceneCaption.close();
  sceneCaption.onclose = () => {
    rooftopShot = null;
    effects.stopSpeech();
    journal.render(true);
  };
  function playMeeting(chapter) {
    onBlur();
    journal.open(false);
    chapter.y = getWalkableGroundY(chapter.x,chapter.z,true);
    rooftopShot = {chapter, elapsed:0};
    sceneCaption.showModal();
  }
  function updateMeeting(dt,now) {
    const {chapter} = rooftopShot;
    const t = rooftopShot.elapsed += dt;
    const line = t < 3.4 ? 'Nia · I counted seven seconds on the roof. The city cameras counted none.' :
      'Nia · Listen to the recorder at Studio 217. That second voice is yours.';
    const caption = sceneCaption.querySelector('p');
    if (caption.textContent !== line) {
      caption.textContent = line;
      if(bank.state.narration) effects.narrate(line);
    }
    storyScene.update(dt,now/1000,chapter,player.position);
    camera.position.set(chapter.x+.36-t*.054,chapter.y+.54,chapter.z-.72+t*.09);
    camera.lookAt(chapter.x-.82,chapter.y+.49,chapter.z-.37);
    if (t>=7) sceneCaption.close();
  }
  const journal = createJournal(mission, WELCOME, storyCommand, echo);
  const echoActive = () => mission.earned && !mission.saved && !mission.objective && !echo.conclusion;
  const echoReady = () => echoActive() && isLanded && !driving && !camTransition.active &&
    !isInsideBuilding && player.grounded && echo.nearby(player.position, isOnRooftop);
  const ember = trafficSystem.cars.find(car => car.name === 'Ember');
  let blackoutAt = null;
  let boardOnArrival = false;
  let storyUse = false;

  const bank = createEconomy(storyStorage);
  for(const car of trafficSystem.cars) car.condition=bank.state.fleet[car.name];
  const effects = createEffects(bank.state);
  const headlamp = new THREE.SpotLight(0xffedc7,0,6,.47,.55,1.4);
  scene.add(headlamp,headlamp.target);
  const residentsWith = status => Object.keys(RESIDENTS).filter(name => social.relationship(name).favor === status);
  function settle() {
    const reward = bank.reconcile(mission.earned, residentsWith('done'));
    if (reward) effects.reward();
    return reward;
  }
  settle();
  let waypoint = null, photoPending = false;
  const albumKey = 'nexora.album.' + storyStorage.id;
  function photos() {
    try {
      const data=JSON.parse(window.localStorage.getItem(albumKey));
      if(Array.isArray(data)) return data.filter(url=>typeof url==='string' && url.startsWith('data:image/jpeg;base64,')).slice(0,4);
    } catch { /* Storage disabled */ }
    return [];
  }
  function capturePhoto() {
    photoPending=false;
    try {
      const canvas=document.createElement('canvas'), source=renderer.domElement;
      const ratio=Math.min(1,720/Math.max(source.width,source.height));
      canvas.width=Math.round(source.width*ratio);
      canvas.height=Math.round(source.height*ratio);
      canvas.getContext('2d').drawImage(source,0,0,canvas.width,canvas.height);
      const album=[canvas.toDataURL('image/jpeg',.78),...photos().slice(0,3)];
      window.localStorage.setItem(albumKey,JSON.stringify(album));
      journal.tell('Photo saved · Open Gallery to download.');
    } catch { journal.tell('Photo could not be saved. Check available browser storage.'); }
  }
  let session;
  let race=null, armed=true, loadingGT=false;
  function publicPose(){
    if(race) return null;
    if(!isLanded || camTransition.active || blackoutAt!==null || rooftopShot) return null;
    const {x,y,z}=driving?.pos || player.position;
    return {x,y,z,yaw:driving?.yaw ?? player.heading,car:driving?.name ?? null};
  }
  async function roomMenu(body,button,line){
    if(location.host!=='127.0.0.1:4188'){
      line('Local multiplayer','Launch npm run multiplayer and open http://127.0.0.1:4188/ in two separate browser profiles. Single-player saves stay on their original port.');
      return;
    }
    const marker=document.createElement('p');
    marker.textContent='Loading room…';
    body.append(marker);
    try{
      const module=await import('./session.js');
      if(!marker.isConnected) return;
      marker.remove();
      session ??= module.createSession(scene,trafficSystem.cars,publicPose);
      session.menu(body,button,line);
    } catch {marker.textContent='Room unavailable.';}
  }
  const wallet = createWallet(bank, () => residentsWith('carrying').map(name =>
    RESIDENTS[name].item + ' → ' + RESIDENTS[name].to), action => {
    if (action === 'open') {
      if (camTransition.active || blackoutAt !== null || people.talking) return false;
      onBlur();
      people.close();
      journal.open(false);
      closeWorldDir();
      effects.motor(null);
      return true;
    }
    if (action === 'photos') return photos();
    if (action === 'capture') { photoPending=true; return; }
    if (action === 'canRecall') return !mission.objective;
    if (action === 'purchase') effects.reward();
    else if (action === 'sound') effects.toggle();
    else storyCommand(action);
  }, (body,button,line) => saveMenu(storyStorage, savePosition, body, button, line),
  (body, button, line, close) => showMap(body, button, line,
    isLanded ? driving?.pos || player.position : null, trafficSystem.cars,
    relay.target || (echoActive() ? echo.chapter : mission.objective), waypoint,
    target => { waypoint = target; }, dest => {
      close();
      if (driving) parkCar();
      jumpToLandmark(dest);
    }, mission.objective ? null : {
      active: Boolean(relay.target), secret: south.mask===15, dispatch:dispatch.active,
      toggle(id) {
        if (relay.target) { relay.cancel(); close(); }
        else {
          if (id==='outage' && !dispatch.claim()) return;
          if (!relay.start(id,south.mask)) return;
          close();
          jumpToLandmark(relay.job.dest);
        }
      }
    }), roomMenu);

  function savePosition() {
    if (below || !isLanded || isOnRooftop || isInsideBuilding || driving || !player.grounded || mission.objective || relay.target ||
        south.upper || south.room(player.position.x,player.position.z) || south.diving)
      return 'Exit to free roam and stand outdoors on foot first.';
    const {x,z} = player.position;
    const cars = trafficSystem.cars.map(car => ({name:car.name,x:car.pos.x,z:car.pos.z,yaw:car.yaw}));
    bank.save();
    storyStorage.setItem('nexora.world.v1',JSON.stringify({x,z,cars,solarAngle}));
    return 'Position and vehicles saved.';
  }

  function restorePosition() {
    let world;
    try { world = JSON.parse(storyStorage.getItem('nexora.world.v1')); } catch { return; }
    const valid = p => Number.isFinite(p?.x) && Number.isFinite(p?.z) &&
      p.x >= -65 && p.x <= 40 && (Math.abs(p.z) <= 40 || southRegion(p.x,p.z));
    if (!valid(world) || player.solid(world.x,world.z,false)) return;
    if (Array.isArray(world.cars)) for (const car of trafficSystem.cars) {
      const saved = world.cars.find(item => item?.name === car.name);
      if (!valid(saved) || saved.x < -40 || !Number.isFinite(saved.yaw) || roadBlocked(saved.x,saved.z)) continue;
      car.park();
      car.yaw = saved.yaw;
      car.group.rotation.set(0,car.yaw,0,'YXZ');
      car.pos.set(saved.x, trafficSystem.groundAt(saved.x,saved.z)+.01, saved.z);
    }
    if (Number.isFinite(world.solarAngle)) solarAngle = world.solarAngle % (Math.PI * 2);
    storyLanding(world.x,world.z);
  }
  window.addEventListener('pagehide', bank.save);

  function placeEmber(z) {
    ember.park();
    ember.yaw = Math.PI;
    ember.group.rotation.set(0, Math.PI, 0, 'YXZ');
    ember.pos.set(12.18, trafficSystem.groundAt(12.18, z) + 0.01, z);
  }

  function storyLanding(x, z) {
    below = false;
    south.reset();
    setRooftopUI(false);
    const point = new THREE.Vector3(x, getWalkableGroundY(x, z), z);
    startLandingTransition(point);
    camTransition.endPos.copy(point);
    camTransition.endPos.y += 0.52;
    camTransition.endTarget.set(x, point.y + 0.28, z - 1.2);
    if (southRegion(x,z)) {
      if (x > 26) camTransition.endTarget.set(34,point.y+.28,54);
      else if (x === -7) camTransition.endTarget.set(-12,point.y-.2,51);
      else if (x === -15) camTransition.endTarget.set(-10,point.y-.5,40);
      else if (z >= 71) camTransition.endTarget.set(7,point.y+.1,74);
      else if (x > 2 && x < 4) camTransition.endTarget.set(6,point.y+.68,46);
      if (camTransition.startPos.distanceTo(point)>9) camTransition.arcHeight=10;
    }
  }

  function storyCommand(action) {
    if (camTransition.active || blackoutAt !== null) return;
    if (['release','keep','consent'].includes(action)) {
      const chapter = echo.chapter;
      if (echoReady() && echo.advance(player.position, isOnRooftop, action)) {
        effects.reward();
        if (chapter.step===0) playMeeting(chapter);
        else journal.render(true);
      } else journal.tell('Move to the indicated location on foot, then open this message again. ' + echo.chapter.line);
      return;
    }
    if (action==='listen') {
      if(!effects.narrate(echo.conclusion || echo.chapter.line)) journal.tell('Enable sound and install a local English voice to hear this message.');
      return;
    }
    if (action === 'talk') {
      if (storyUse) interact();
      else journal.open(false);
      return;
    }
    if (action === 'pause') {
      mission.pause();
      journal.render();
      return;
    }
    if (driving) parkCar();
    onBlur();
    closeWorldDir();
    journal.open(false);
    if (action === 'rooftop' || action === 'quay') {
      jumpToLandmark(action);
      return;
    }
    if (action === 'parking') {
      storyLanding(12.93, -16.55);
      return;
    }
    if (action === 'home') {
      storyLanding(13.5, -19.48);
      return;
    }
    if (action === 'recall') {
      placeEmber(-16.55);
      jumpToLandmark('ember');
      return;
    }
    relay.cancel();
    mission.start(action === 'restart');
    journal.render();
    const stage = mission.objective.id;
    setAutoCycleUI(false);
    targetNightMix = stage === 'door' ? 0.88 : 0.46;
    isNight = targetNightMix > 0.5;
    dayNightBtn.textContent = isNight ? '☀ Day' : '🌙 Night';
    placeEmber(stage === 'door' ? -16.55 : stage === 'park' ? -11.7 : -5.85);
    boardOnArrival = stage === 'cross' || stage === 'park';
    if (stage === 'meet') storyLanding(12.78, -2.93);
    else if (stage === 'keys') storyLanding(12.96, -3.78);
    else if (stage === 'door') storyLanding(12.93, -17.06);
    else storyLanding(12.66, ember.pos.z);
  }

  function progressStory(use = false) {
    if (!mission.advance(driving?.pos || player.position, driving, use)) return;
    storyUse = false;
    journal.render(mission.objective?.id === 'keys');
    if (['park', 'door'].includes(mission.objective?.id)) {
      setAutoCycleUI(false);
      targetNightMix = mission.objective.id === 'door' ? 1 : 0.74;
      isNight = true;
      dayNightBtn.textContent = '☀ Day';
    }
    if (!mission.objective) {
      settle();
      setAutoCycleUI(false);
      onBlur();
      blackoutAt = performance.now();
      journal.outage(0);
    }
  }

  function updateStory(dt, now) {
    const outside = isLanded && !isInsideBuilding && !isOnRooftop && !camTransition.active;
    const point = driving?.pos || player.position;
    storyUse = false;
    if (outside && mission.objective) progressStory();
    const goal = mission.objective;
    const needsCar = goal && ['enter', 'cross', 'park'].includes(goal.id);
    const target = needsCar && driving !== ember ? ember.pos : goal;
    let prompt = '';
    if (goal && outside) {
      storyUse = !driving && player.grounded && !needsCar &&
        Math.hypot(point.x - goal.x, point.z - goal.z) <= 0.94;
      if (storyUse) prompt = touchControls.matches ? 'Use' : 'E · Use';
      else if (driving && (driving !== ember || goal.id === 'door')) prompt = Math.abs(driving.speed) > 0.08 ? 'Stop & exit' : 'Exit';
      else if (needsCar && !driving && ember.contains(point.x, point.z, 0.55)) prompt = 'Enter';
    } else if (goal) prompt = 'Retry';
    if (relay.target) {
      const mode = driving ? 'drive' : south.diving ? 'dive' : 'walk';
      const result = relay.tick(outside && (driving || player.grounded) ? point : null, dt, mode);
      if (result) {
        if (result === 'paid') {
          bank.completeRelay(relay.job);
          effects.reward();
        }
        journal.tell(result === 'paid' ? relay.job.name + ' complete · +' + relay.job.pay + ' Cr' : 'Time expired. Retry from the Map.');
      } else {
        const next = relay.target;
        next.y = next.mode === 'dive' ? south.ground(next.x,next.z) : getWalkableGroundY(next.x,next.z,false);
        journal.track(point, next, groundLook.yaw, (next.mode !== mode ? next.mode + ' · ' : '') + relay.seconds + 's · ' +
          Math.round(Math.hypot(point.x-next.x,point.z-next.z)/.32) + ' m');
        storyScene.update(dt, now / 1000, outside ? next : null, point);
        return;
      }
    }
    if (echoActive()) {
      const next = echo.chapter;
      const local = isLanded && !camTransition.active && (next.step === 0 ? isOnRooftop :
        outside && !southRegion(point.x,point.z) && (point.x < -41) === (next.x < -41));
      journal.track(point, local ? next : null, groundLook.yaw, echoReady() ? 'Open phone' : '');
      next.y = getWalkableGroundY(next.x, next.z);
      storyScene.update(dt, now / 1000, local ? next : null, point);
      return;
    }
    if (outside && waypoint && Math.hypot(point.x-waypoint.x,point.z-waypoint.z) < .5) waypoint = null;
    journal.track(point, target || (outside && waypoint), groundLook.yaw, prompt);
    storyScene.update(dt, now / 1000, outside ? target : null, point);
  }

  function parkCar() {
    driving.park();
    bank.save();
    driving = null;
    driveMessage = '';
    input.reset();
    keysDown.clear();
  }

  function toggleCar() {
    if (!isLanded || camTransition.active || isInsideBuilding || isOnRooftop) return;
    if (driving) {
      if (Math.abs(driving.speed) > 0.08) {
        driveMessage = 'Stop before exiting';
        return;
      }
      const exit = trafficSystem.exitPoint(driving, roadBlocked);
      if (!exit) {
        driveMessage = 'Exit blocked · Move the car';
        return;
      }
      player.spawn(exit, groundLook.yaw, false);
      parkCar();
    } else {
      const car = trafficSystem.nearbyCar(player.position);
      if (!car || !player.grounded) return;
      driving = car;
      input.reset();
      keysDown.clear();
      player.hide();
      groundLook.targetYaw = groundLook.yaw = car.yaw + Math.PI;
      groundLook.targetPitch = groundLook.pitch = -0.28;
    }
  }

  const pollPad=createPad();
  function updateDriving(dt,state) {
    const { x, z } = driving.pos;
    const health=driving.condition.health;
    trafficSystem.drive(driving, dt, state, roadBlocked);
    if (health!==driving.condition.health) bank.save();
    if (bank.travel(Math.hypot(driving.pos.x - x, driving.pos.z - z) / 0.32)) effects.reward();
    player.followCar(dt, driving, camera, groundLook, state, roadBlocked);
    if (Math.abs(driving.speed) <= 0.08 && driveMessage.startsWith('Stop')) driveMessage = '';
    if (Math.abs(driving.speed) > 0.08 && driveMessage.startsWith('Exit')) driveMessage = '';
  }

  const updateGroundWalking = (dt,state) => {
    const { x, z } = player.position;
    if (southRegion(x,z)) {
      south.movement(x,z,Boolean(state.x || state.forward || state.jump));
      state.swimming = depth(x,z) > .2;
      state.seated = south.seated;
      state.inRoom = !south.upper && Boolean(south.room(x,z));
      if (state.swimming) state.run = state.jump = state.crouch = false;
    }
    state.boost = bank.state.boostUntil > Date.now();
    if (below) state.inRoom=true;
    player.update(dt, camera, groundLook, state, isInsideBuilding, isOnRooftop);
    if (player.grounded && !state.swimming) effects.step(Math.hypot(player.position.x - x, player.position.z - z));
    const { x: curX, z: curZ } = player.position;

    // Seamless transition when walking directly through the revolving glass door
    if (!isInsideBuilding && !isOnRooftop && curZ > -18.45 && curZ < -15.88 && curX >= HERO_X - 0.60 && curX <= HERO_X + 0.60) {
      setInsideUI(true);
      controls.minDistance = 0.22;
      controls.maxDistance = 1.85;
    } else if (isInsideBuilding && curZ > -15.80 && curX >= HERO_X - 0.65 && curX <= HERO_X + 0.65) {
      setInsideUI(false);
      controls.minDistance = 2.0;
      controls.maxDistance = 42.0;
    }
  };

  let nearElevatorTrigger = false;
  let nearDeskTrigger = false;

  const touchControls = matchMedia('(any-pointer: coarse), (max-width: 760px)');
  const updateProximityTriggers = () => {
    if (!isLanded || camTransition.active || driving) {
      if (proximityPrompt) proximityPrompt.classList.remove('visible');
      trafficSystem.gateController.setPedestrianNear(Boolean(driving && Math.hypot(driving.pos.x - ENTRY_X, driving.pos.z - (HERO_Z + 8.65)) < 2.35));
      nearEntryTrigger = false;
      nearGateTrigger = false;
      nearElevatorTrigger = false;
      nearDeskTrigger = false;
      return;
    }

    const distDoor = Math.hypot(player.position.x - HERO_X, player.position.z - (HERO_Z + 1.46));
    const distGate = Math.hypot(player.position.x - ENTRY_X, player.position.z - (HERO_Z + 8.65));
    const distElevator = Math.hypot(player.position.x - (HERO_X - 2.3), player.position.z - (HERO_Z - 1.15));
    const distDesk = Math.hypot(player.position.x - HERO_X, player.position.z - (HERO_Z - 0.38));

    nearEntryTrigger = !isOnRooftop && distDoor < 2.25;
    nearGateTrigger = !isInsideBuilding && !isOnRooftop && distGate < 2.35;
    nearElevatorTrigger = isInsideBuilding && distElevator < 1.55;
    nearDeskTrigger = isInsideBuilding && distDesk < 1.35;

    if (trafficSystem) {
      trafficSystem.gateController.setPedestrianNear(nearGateTrigger);
    }

    if (proximityPrompt) {
      if (isOnRooftop) {
        proximityPrompt.textContent = touchControls.matches ? 'Use · Return to lobby' : 'Rooftop Terrace  •  Press E or ↓ Lobby to Return';
        proximityPrompt.classList.add('visible');
      } else if (nearElevatorTrigger) {
        proximityPrompt.textContent = touchControls.matches ? 'Use · Rooftop' : 'Press E or Double-Click Elevator for Rooftop Terrace';
        proximityPrompt.classList.add('visible');
      } else if (nearDeskTrigger) {
        proximityPrompt.textContent = touchControls.matches ? 'Use · Directory' : 'Click Reception Desk or Press E for World Directory';
        proximityPrompt.classList.add('visible');
      } else if (isInsideBuilding && nearEntryTrigger) {
        proximityPrompt.textContent = touchControls.matches ? 'Use · Exit lobby' : 'Press E to Exit Building  •  WASD / Arrows to Walk';
        proximityPrompt.classList.add('visible');
      } else if (!isInsideBuilding && (nearEntryTrigger || nearGateTrigger)) {
        proximityPrompt.textContent = touchControls.matches ? 'Use · Enter lobby' : 'Press E or Double-Click Gate to Enter Building';
        proximityPrompt.classList.add('visible');
      } else {
        proximityPrompt.classList.remove('visible');
      }
    }
  };

  const closeWorldDir = () => {
    if (worldDirMenu) worldDirMenu.classList.remove('visible');
    if (worldDirBtn) worldDirBtn.setAttribute('aria-expanded', 'false');
  };

  const jumpToLandmark = (dest) => {
    closeWorldDir();
    if (Object.hasOwn(stops,dest)) {
      if (driving) parkCar();
      storyLanding(...stops[dest]);
      return;
    }
    if (dest === 'quay') {
      if (driving) parkCar();
      storyLanding(-54, 8);
      return;
    }
    if (dest === 'ember' || dest === 'lagoon') {
      const car = trafficSystem.cars.find(c => c.name.toLowerCase() === dest);
      const fromRoof = isOnRooftop;
      setRooftopUI(false);
      const point = trafficSystem.exitPoint(car, roadBlocked);
      if (!point) {
        setRooftopUI(fromRoof);
        return;
      }
      startLandingTransition(point);
      camTransition.endPos.copy(point);
      camTransition.endPos.y += 0.5;
      camTransition.endTarget.copy(car.pos);
      camTransition.endTarget.y += 0.32;
      return;
    }
    if (dest === 'sky') {
      if (isLanded) startReturnToSky();
      return;
    }
    if (dest === 'lobby') {
      setRooftopUI(false);
      startEnterBuildingTransition();
      return;
    }
    if (dest === 'rooftop') {
      startElevatorToRooftopTransition();
      return;
    }
    if (dest === 'hero') {
      startLandingTransition(new THREE.Vector3(HERO_X, 0, HERO_Z + 4.0));
      return;
    }
    if (dest === 'boulevard') {
      const by = evalEarthCurvatureY(AVE_X, -5.0) + evalIslandElevation(AVE_X, -5.0);
      startLandingTransition(new THREE.Vector3(AVE_X, by, -5.0));
      return;
    }
    if (dest === 'village') {
      if (!isLanded && !camTransition.active) {
        savedSkyPose.position.copy(camera.position);
        savedSkyPose.target.copy(controls.target);
      } else if (isLanded) {
        syncControlsTargetFromLook();
      }
      const wy = evalEarthCurvatureY(TOWN_CENTER.x, TOWN_CENTER.y) + evalIslandElevation(TOWN_CENTER.x, TOWN_CENTER.y);
      camTransition.active = true;
      camTransition.elapsed = 0;
      camTransition.duration = isLanded ? 1.25 : 1.85;
      camTransition.mode = 'land';
      camTransition.startPos.copy(camera.position);
      camTransition.endPos.set(TOWN_CENTER.x + 3.4, wy + 1.85, TOWN_CENTER.y + 3.8);
      camTransition.startTarget.copy(controls.target);
      camTransition.endTarget.set(TOWN_CENTER.x - 0.5, wy + 0.55, TOWN_CENTER.y - 0.6);
      camTransition.arcHeight = isLanded ? 1.1 : 2.6;
      setInsideUI(false);
      setRooftopUI(false);
      controls.enabled = false;
      return;
    }
    if (dest === 'coast') {
      const cx = -18.0;
      const cz = 8.0;
      const cy = evalEarthCurvatureY(cx, cz) + Math.max(0.25, evalIslandElevation(cx, cz));
      startLandingTransition(new THREE.Vector3(cx, cy, cz));
    }
  };

  const onWorldDirToggle = (e) => {
    e.stopPropagation();
    if (!worldDirMenu) return;
    const next = !worldDirMenu.classList.contains('visible');
    worldDirMenu.classList.toggle('visible', next);
    if (worldDirBtn) worldDirBtn.setAttribute('aria-expanded', String(next));
  };
  const onWorldDirMenuClick = (e) => {
    const btn = e.target.closest('button[data-dest]');
    if (btn) jumpToLandmark(btn.dataset.dest);
  };
  const onDocClickCloseDir = (e) => {
    if (worldDirMenu && worldDirMenu.classList.contains('visible')) {
      if (!worldDirMenu.contains(e.target) && e.target !== worldDirBtn) {
        closeWorldDir();
      }
    }
  };
  if (worldDirBtn) worldDirBtn.addEventListener('click', onWorldDirToggle);
  if (worldDirMenu) worldDirMenu.addEventListener('click', onWorldDirMenuClick);
  document.addEventListener('click', onDocClickCloseDir);

  const onReturnClick = () => startReturnToSky();
  const onExitBuildingClick = () => {
    if (isOnRooftop) {
      setRooftopUI(false);
      startEnterBuildingTransition();
    } else {
      startExitBuildingTransition();
    }
  };
  const onDayNightClick = () => toggleDayNight();
  const onKeyDown = (event) => {
    if (wallet.open || rooftopShot) return;
    if (blackoutAt !== null) return;
    if (people.open && event.key === 'Escape') {
      people.close();
      return;
    }
    if (people.talking) return;
    if (event.target && (event.target.tagName === 'INPUT' || event.target.tagName === 'SELECT')) return;
    if (isLanded && !camTransition.active) {
      if (event.code === 'Space' || event.code.startsWith('Arrow')) event.preventDefault();
      if (!event.repeat) input.action(event.code);
    }
    keysDown.add(event.code);
    if (event.key === 'Escape') {
      if (isOnRooftop) {
        setRooftopUI(false);
        startEnterBuildingTransition();
      } else if (isInsideBuilding) {
        startExitBuildingTransition();
      } else if (isLanded) {
        startReturnToSky();
      }
    } else if (event.key === 'n' || event.key === 'N') {
      toggleDayNight();
    } else if ((event.key === 'e' || event.key === 'E') && !event.repeat) {
      interact();
    }
  };
  function interact() {
    if (driving || blackoutAt !== null || people.talking) return;
    if (archivePrompt && isLanded && !camTransition.active && player.grounded) {
      const {x,z} = player.position;
      const action = archiveAction(x,z,below);
      if (!action) return;
      if (action === 'Read consent logs') {
        if (echo.investigate(player.position,below)) {
          effects.reward();
          journal.render();
        }
        journal.tell('Archive 07 · Every resident signed a rescue waiver. No one agreed to lose their memories.');
      } else {
        below = !below;
        player.spawn({x:-54,z:-4},0,false);
        groundLook.yaw = groundLook.targetYaw = 0;
      }
      return;
    }
    if (localAction && isLanded && !camTransition.active && player.grounded) {
      const action = south.action(player.position.x,player.position.z);
      if (!action) return;
      localAction = null;
      if (action.motion) {
        if (!player.traverse(action.motion,...action.travel)) south.inform('Landing blocked');
      } else if (action.travel) storyLanding(...action.travel);
      else if (action.purchase) {
        const ok = bank.buy(action.purchase);
        if (ok) effects.reward();
        south.inform(ok ? 'Coffee added to inventory' : 'Check credits or inventory space');
      } else {
        const message = action.run();
        if (message) south.inform(message);
      }
      return;
    }
    if (nearCitizen && !camTransition.active && !storyUse) {
      people.talk(nearCitizen);
      return;
    }
    if (storyUse && !camTransition.active) {
      progressStory(true);
      return;
    }
    if (isLanded && !camTransition.active) {
      if (isOnRooftop) {
        setRooftopUI(false);
        startEnterBuildingTransition();
      } else if (nearElevatorTrigger) {
        startElevatorToRooftopTransition();
      } else if (nearDeskTrigger && worldDirMenu) {
        const next = !worldDirMenu.classList.contains('visible');
        worldDirMenu.classList.toggle('visible', next);
        if (worldDirBtn) worldDirBtn.setAttribute('aria-expanded', String(next));
      } else if (isInsideBuilding && nearEntryTrigger) {
        startExitBuildingTransition();
      } else if (!isInsideBuilding && (nearEntryTrigger || nearGateTrigger)) {
        startEnterBuildingTransition();
      }
    }
  };
  const onKeyUp = (event) => {
    keysDown.delete(event.code);
  };
  const onBlur = () => {
    keysDown.clear();
    input.reset();
    groundLook.active = false;
  };
  if (returnSkyBtn) {
    returnSkyBtn.addEventListener('click', onReturnClick);
  }
  if (exitBuildingBtn) {
    exitBuildingBtn.addEventListener('click', onExitBuildingClick);
  }
  if (dayNightBtn) {
    dayNightBtn.addEventListener('click', onDayNightClick);
  }
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);

  // Responsive resize
  const onResize = () => {
    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    if (!isLanded && !camTransition.active) {
      frameWordForViewport(camera, controls, totalWidth, maxHeight);
    }
  };
  window.addEventListener('resize', onResize);

  // Animation loop
  const monitor = createPerformanceMonitor(renderer, aiCitizens, level => {
    detailLevel = level;
    setWorldDetail(level);
    meridian?.setQuality(level);
  },software,performance.now()-began);
  let rafId = 0;
  let lastTime = performance.now();

  const animate = (now) => {
    rafId = requestAnimationFrame(animate);
    const frameMs = now - lastTime;
    if (bank.state.saver && frameMs < 32) return;
    const dt = Math.min(0.1, frameMs * 0.001);
    lastTime = now;
    wallet.update();
    if (wallet.open || document.hidden) return;
    if (race) { race.frame(dt); return; }
    if (isLanded && !camTransition.active && !loadingGT) {
      const {x,z} = driving?.pos || player.position;
      const distance = Math.hypot(x-stops.circuit[0],z-stops.circuit[1]);
      if(distance>2.4) armed=true;
      if(armed && distance<1.45 && !relay.target && !mission.objective && !people.talking){
        armed=false;
        loadingGT=true;
        driving?.park();
        keysDown.clear();
        effects.motor(null);
        import('./race.js').then(({startGT})=>{
          race=startGT(renderer,bank,effects,()=>{ race=null; lastTime=performance.now(); });
        }).catch(error=>{console.error(error); alert('Circuit unavailable. Leave the gate and return to retry.');})
          .finally(()=>{loadingGT=false;});
      }
    }
    if(loadingGT) return;

    if (blackoutAt !== null) {
      const seconds = (now - blackoutAt) / 1000;
      journal.outage(seconds);
      if (seconds < 7) return;
      blackoutAt = null;
      solarAngle = Math.PI / 4;
      targetNightMix = 0;
      isNight = false;
      dayNightBtn.textContent = '🌙 Night';
      journal.render(true);
    }

    if (camTransition.active) {
      camTransition.elapsed += Math.min(dt, 0.05);
      const rawT = Math.min(camTransition.elapsed / camTransition.duration, 1);
      // Quintic smootherstep for buttery acceleration & deceleration
      const s = rawT * rawT * rawT * (rawT * (6 * rawT - 15) + 10);
      const arc = Math.sin(rawT * Math.PI) * camTransition.arcHeight;

      camera.position.lerpVectors(camTransition.startPos, camTransition.endPos, s);
      camera.position.y += arc;
      controls.target.lerpVectors(camTransition.startTarget, camTransition.endTarget, s);

      if (rawT >= 1) {
        camTransition.active = false;
        if (
          camTransition.mode === 'enter' ||
          camTransition.mode === 'land' ||
          camTransition.mode === 'exit' ||
          camTransition.mode === 'rooftop'
        ) {
          controls.enabled = false;
          lookDirScratch.subVectors(camTransition.endTarget, camTransition.endPos).normalize();
          groundLook.yaw = groundLook.targetYaw = Math.atan2(-lookDirScratch.x, -lookDirScratch.z);
          groundLook.pitch = groundLook.targetPitch = Math.asin(THREE.MathUtils.clamp(lookDirScratch.y, -0.95, 0.95));
          camera.rotation.set(groundLook.pitch, groundLook.yaw, 0, 'YXZ');
          setLandedUI(true);
          setInsideUI(camTransition.mode === 'enter');
          setRooftopUI(camTransition.mode === 'rooftop');
          player.spawn(camTransition.endPos, groundLook.yaw, isInsideBuilding);
          if (boardOnArrival) {
            boardOnArrival = false;
            toggleCar();
          }
        } else {
          controls.enabled = true;
          controls.minDistance = 6.5;
          controls.maxDistance = 28.0;
          controls.minPolarAngle = Math.PI * 0.16;
          controls.maxPolarAngle = Math.PI * 0.60;
          setInsideUI(false);
          setRooftopUI(false);
          frameWordForViewport(camera, controls, totalWidth, maxHeight);
        }
      }
    }

    // Optional continuous Dawn -> Day -> Sunset -> Night solar/lunar orbit
    if (isAutoCycle || !mission.objective) {
      const daySeconds = isAutoCycle ? 48 : 720;
      solarAngle = (solarAngle + dt * (Math.PI * 2 / daySeconds)) % (Math.PI * 2);
      const sunElev = Math.sin(solarAngle) * 0.56;
      targetNightMix = THREE.MathUtils.smoothstep(-sunElev, -0.10, 0.16);
      const nowNight = targetNightMix > 0.5;
      if (nowNight !== isNight) {
        isNight = nowNight;
        if (dayNightBtn) {
          dayNightBtn.innerHTML = isNight ? '&#x2600;&#xFE0F; Day' : '&#x1F319; Night';
        }
      }
    }

    hour = (isAutoCycle || !mission.objective) ? (6 + solarAngle * 12 / Math.PI) % 24 :
      targetNightMix > 0.95 ? 2.28 : targetNightMix > 0.5 ? 20 : targetNightMix > 0 ? 18 : 9;

    // Smoothly transition Day <-> Night atmosphere
    if (Math.abs(nightMix - targetNightMix) > 0.0005) {
      const alpha = 1 - Math.exp(-Math.min(dt, 0.05) * 2.1);
      nightMix = THREE.MathUtils.lerp(nightMix, targetNightMix, alpha);
    } else {
      nightMix = targetNightMix;
    }

    if (isLanded && !camTransition.active) {
      const lookAlpha = 1 - Math.exp(-Math.min(dt, 0.05) * 14.0);
      groundLook.yaw += (groundLook.targetYaw - groundLook.yaw) * lookAlpha;
      groundLook.pitch += (groundLook.targetPitch - groundLook.pitch) * lookAlpha;
      if (rooftopShot) player.hide();
      else {
        const state = input.read();
        if (!people.open && document.hasFocus()) {
          let pad;
          try { pad=navigator.getGamepads?.()?.find(p=>p?.mapping==='standard'); } catch { /* Permission policy */ }
          const command=pollPad(pad,state,groundLook,dt,driving);
          if(command==='use') interact();
          if(command==='car') toggleCar();
        }
        if (!camTransition.active) {
          if (driving) updateDriving(dt,state);
          else updateGroundWalking(dt,state);
        }
      }
    } else {
      if (driving) parkCar();
      player.hide();
      controls.update();
    }
    updateProximityTriggers();
    if (rooftopShot) updateMeeting(dt,now);
    else updateStory(dt, now);
    if (visiting && !camTransition.active) {
      if (isLanded && player.position.distanceTo(visiting.pos) < 1.12) people.talk(visiting);
      else aiCitizens.meet(null);
      visiting = null;
    }
    updateNeighbors();
    if (camTransition.active || !isLanded || player.position.x>=-41) below=false;
    archivePrompt = isLanded && !camTransition.active && !driving && player.grounded &&
      !relay.target && archiveAction(player.position.x,player.position.z,below);
    if(archivePrompt){
      proximityPrompt.textContent=(touchControls.matches?'Use · ':'E · ')+archivePrompt;
      proximityPrompt.classList.add('visible');
    }
    localAction = null;
    if (isLanded && !camTransition.active && !driving && southRegion(player.position.x,player.position.z)) {
      const {x,z} = player.position;
      if(!mission.objective && !relay.target && !south.upper && dispatch.tick(dt))
        south.inform('Power outage · Open Map for emergency dispatch');
      if (player.grounded) localAction = south.action(x,z);
      const text = south.notice || (localAction && (touchControls.matches ? 'Use · ' : 'E · ') +
        localAction.label + (localAction.purchase ? ' · ' + bank.prices.coffee + ' Cr' : ''));
      if (text) {
        proximityPrompt.textContent = text;
        proximityPrompt.classList.add('visible');
      }
    } else if (!isLanded || !southRegion(player.position.x,player.position.z)) south.reset();
    people.update(hour);
    effects.motor(driving);
    headlamp.intensity = driving && nightMix>.28 ? 3.2*nightMix : 0;
    if(headlamp.intensity){
      const {pos,yaw}=driving;
      const dx=Math.sin(yaw),dz=Math.cos(yaw);
      headlamp.position.set(pos.x+dx*.37,pos.y+.2,pos.z+dz*.37);
      headlamp.target.position.set(pos.x+dx*3,pos.y-.07,pos.z+dz*3);
    }
    input.active(isLanded && !camTransition.active && !people.talking,
      archivePrompt || localAction || nearCitizen || storyUse || isOnRooftop || nearEntryTrigger || nearGateTrigger || nearElevatorTrigger || nearDeskTrigger);
    input.vehicle(driving, !driving && isLanded && !isInsideBuilding && !isOnRooftop &&
      player.grounded && trafficSystem.nearbyCar(player.position), driveMessage);
    wordGroup.visible = camera.position.y > -7;
    if (wordGroup.visible) physics.update(dt);
    aiCitizens.update(dt, now * 0.001, camera, nightMix, hour);
    updateSky(now * 0.001, camera, nightMix, Math.min(dt, 0.05), isAutoCycle || !mission.objective ? solarAngle : null);
    monitor.beforeRender();
    const density = scene.fog.density;
    fogColor.copy(scene.fog.color);
    if (!meridian && (camera.position.z > 26 || (camTransition.active && camTransition.endPos.z > 29))) {
      meridian = createSouth(scene,south,touchControls.matches);
      meridian.setQuality(detailLevel);
    }
    meridian?.update(now * .001,camera,nightMix);
    effects.thunder(meridian?.lightning);
    quay.update(now * .001, camera, below);
    session?.update(dt);
    renderFrame(now*.001,nightMix,detailLevel===0);
    if (!loadingOverlay.hidden && !loadingOverlay.classList.contains('hidden')) {
      loadingOverlay.classList.add('hidden');
      document.getElementById('boot-time').textContent =
        (software ? 'Software' : 'WebGL') + ' · First frame ' + ((performance.now()-began)/1000).toFixed(2) + ' s';
    }
    if(photoPending) capturePhoto();
    scene.fog.density = density;
    scene.fog.color.copy(fogColor);
    monitor.sample(frameMs);
  };
  rafId = requestAnimationFrame(animate);

  restorePosition();

  // Clean resource disposal
  const cleanup = () => {
    cancelAnimationFrame(rafId);
    window.removeEventListener('pagehide', bank.save);
    bank.save();
    session?.dispose();
    wallet.dispose();
    headlamp.dispose();
    scene.remove(headlamp,headlamp.target);
    effects.dispose();
    sceneCaption.remove();
    journal.dispose();
    storyScene.dispose();
    monitor.dispose();
    input.dispose();
    meridian?.dispose();
    quay.dispose();
    player.dispose();
    window.removeEventListener('resize', onResize);
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('blur', onBlur);
    if (returnSkyBtn) {
      returnSkyBtn.removeEventListener('click', onReturnClick);
    }
    if (exitBuildingBtn) {
      exitBuildingBtn.removeEventListener('click', onExitBuildingClick);
    }
    if (dayNightBtn) {
      dayNightBtn.removeEventListener('click', onDayNightClick);
    }
    if (autoCycleBtn) {
      autoCycleBtn.removeEventListener('click', onAutoCycleClick);
    }
    if (worldDirBtn) worldDirBtn.removeEventListener('click', onWorldDirToggle);
    if (worldDirMenu) worldDirMenu.removeEventListener('click', onWorldDirMenuClick);
    document.removeEventListener('click', onDocClickCloseDir);
    renderer.domElement.removeEventListener('dblclick', onDoubleClick);
    renderer.domElement.removeEventListener('pointerdown', onLookPointerDown);
    renderer.domElement.removeEventListener('pointerup', onPointerUp);
    window.removeEventListener('pointermove', onLookPointerMove);
    window.removeEventListener('pointerup', onLookPointerEnd);
    window.removeEventListener('pointercancel', onLookPointerEnd);
    for (const geometry of new Set(letterMeshes.map(mesh=>mesh.geometry))) geometry.dispose();
    for (const mesh of letterMeshes) {
      mesh.material.dispose();
    }
    people.dispose();
    aiCitizens.dispose();
    worldActions.dispose();
    disposeScene();
  };
  window.addEventListener('beforeunload', cleanup, { once: true });
}

async function startGame() {
try { await init(); } catch(err) {
  console.error('Failed to initialize 3D Jelly Typography:', err);
  const overlay = document.getElementById('loading-overlay');
  if (overlay) {
    overlay.classList.remove('hidden');
    overlay.innerHTML = '<span>Unable to start WebGL. Check graphics acceleration and try again.</span><button>Retry</button>';
    overlay.querySelector('button').onclick = () => location.reload();
  }
}
}
if (document.readyState==='complete') startGame();
else window.addEventListener('load',()=>setTimeout(startGame,80),{once:true});
