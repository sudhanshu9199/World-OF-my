import { softwareDevice, createSoftwareDraw } from './softwareDraw.js';
import { detailBudget, twilight } from './atmosphere.js';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createSkyEnvironment } from './skyScene.js';
import { createOceanSurface } from './oceanSurface.js';
import { createIslandSurface, ISLAND_CENTER, SEA_LEVEL } from './islandSurface.js';

/**
 * Initializes the Three.js renderer, studio scene, lighting, environment map,
 * minimal shadow-receiving floor, and damped OrbitControls.
 */
export async function createStudioScene(container,progress) {
  const width = container.clientWidth || window.innerWidth;
  const height = container.clientHeight || window.innerHeight;

  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    powerPreference: 'high-performance',
  });
  const software = softwareDevice(renderer);
  let draw = software ? createSoftwareDraw() : null;
  renderer.setPixelRatio(software ? .55 : Math.min(window.devicePixelRatio || 1, 1.25));
  renderer.setSize(width, height);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.14;
  renderer.shadowMap.enabled = !software;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#66cce8');
  scene.fog = new THREE.FogExp2('#9ad9ee', 0.0085);

  await progress('Lighting the coastline…');
  const sky = createSkyEnvironment(scene);
  const ocean = createOceanSurface(scene, sky.sunDir, sky.moonDir);
  const mainland = new THREE.Group();
  scene.add(mainland);
  const island = await createIslandSurface(mainland, progress, software);
  // The southern car uses the city's geometry but lives outside the mainland sector.
  const citrine = island.trafficSystem.cars.find(car => car.name === 'Citrine');
  if (citrine) scene.attach(citrine.group);

  // Studio environment reflections for glossy jelly highlights
  let studioTarget;
  function loadStudio() {
    if (studioTarget || software) return;
    const pmrem = new THREE.PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    studioTarget = pmrem.fromScene(room, 0.04);
    scene.environment = studioTarget.texture;
    room.dispose();
    pmrem.dispose();
  }

  const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 320);
  camera.position.set(0, 1.1, 13.5);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.06;
  controls.enablePan = false;
  controls.minDistance = 6.5;
  controls.maxDistance = 28;
  controls.minPolarAngle = Math.PI * 0.16;
  controls.maxPolarAngle = Math.PI * 0.60;
  controls.target.set(0, 0, 0);
  controls.update();

  // Sunlit sky + warm horizon bounce lighting
  const hemiLight = new THREE.HemisphereLight('#dff5ff', '#f6dbb5', 0.95);
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight('#fff6de', 1.65);
  keyLight.position.copy(sky.sunDir).multiplyScalar(14);
  keyLight.position.z = Math.abs(keyLight.position.z) * 0.75; // keep front-lit specularity on jelly faces
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(768, 768);
  keyLight.shadow.camera.near = 1;
  keyLight.shadow.camera.far = 28;
  keyLight.shadow.camera.left = -9;
  keyLight.shadow.camera.right = 9;
  keyLight.shadow.camera.top = 5;
  keyLight.shadow.camera.bottom = -5;
  keyLight.shadow.bias = -0.0005;
  scene.add(keyLight);

  // Dedicated sunlit directional shadow caster for the 3D coastline, boulders, trees & cottages
  const coastSunLight = new THREE.DirectionalLight('#ffeac2', 1.15);
  coastSunLight.position.set(
    ISLAND_CENTER.x + sky.sunDir.x * 42,
    SEA_LEVEL + sky.sunDir.y * 42 + 12,
    ISLAND_CENTER.y + sky.sunDir.z * 42
  );
  coastSunLight.target.position.set(ISLAND_CENTER.x, SEA_LEVEL, ISLAND_CENTER.y);
  coastSunLight.castShadow = true;
  coastSunLight.shadow.mapSize.set(1024, 1024);
  coastSunLight.shadow.camera.near = 5;
  coastSunLight.shadow.camera.far = 120;
  coastSunLight.shadow.camera.left = -48;
  coastSunLight.shadow.camera.right = 48;
  coastSunLight.shadow.camera.top = 48;
  coastSunLight.shadow.camera.bottom = -48;
  coastSunLight.shadow.bias = -0.00025;
  coastSunLight.shadow.normalBias = 0.028;
  scene.add(coastSunLight);
  scene.add(coastSunLight.target);

  const fillLight = new THREE.DirectionalLight('#47e6ff', 0.95);
  fillLight.position.set(-7.0, 3.5, 5.5);
  scene.add(fillLight);

  const rimLight = new THREE.DirectionalLight('#fff2d6', 1.35);
  rimLight.position.set(0, 5.5, -8.5);
  scene.add(rimLight);

  // Subtle under-glow light to give translucent cyan jelly extra depth
  const underGlow = new THREE.PointLight('#00d4ff', 1.8, 12, 1.6);
  underGlow.position.set(0, -0.8, 1.2);
  scene.add(underGlow);

  const dayBgCol = new THREE.Color('#66cce8');
  const nightBgCol = new THREE.Color('#0b1838');
  const dayFogCol = new THREE.Color('#9ad9ee');
  const nightFogCol = new THREE.Color('#1a1f45');
  const dayHemiSky = new THREE.Color('#dff5ff');
  const nightHemiSky = new THREE.Color('#4a72b8');
  const dayHemiGround = new THREE.Color('#f6dbb5');
  const nightHemiGround = new THREE.Color('#15203b');
  const dayKeyCol = new THREE.Color('#fff6de');
  const nightKeyCol = new THREE.Color('#86b5ff');
  const dayCoastCol = new THREE.Color('#ffeac2');
  const nightCoastCol = new THREE.Color('#9ac2ff');
  const dayRimCol = new THREE.Color('#fff2d6');
  const nightRimCol = new THREE.Color('#70adff');
  const sunset = new THREE.Color('#ff974c');
  const roseFog = new THREE.Color('#f4a087');
  const lightDirScratch = new THREE.Vector3();

  const updateSky = (elapsed, cam, nightMix = 0, dt = 0.016, solarAngle = null) => {
    mainland.visible = cam.position.y > -8 || (cam.position.z < 31 && cam.position.x > -42);
    if (citrine) citrine.group.visible = cam.position.z > 24;
    const windStrength = 1.0 + 0.35 * Math.sin(elapsed * 0.14) + 0.16 * Math.cos(elapsed * 0.31);
    sky.update(elapsed, cam, nightMix, windStrength, solarAngle);
    const dusk = twilight(nightMix);
    ocean.update(elapsed, nightMix, windStrength, dusk);
    island.update(elapsed, nightMix, dt, windStrength, cam ? cam.position : null);

    scene.background.copy(dayBgCol).lerp(nightBgCol, nightMix);
    scene.fog.color.copy(dayFogCol).lerp(nightFogCol, nightMix).lerp(roseFog, dusk * 0.75);
    scene.fog.density = THREE.MathUtils.lerp(0.011, 0.014, nightMix) + dusk * 0.009;

    hemiLight.color.copy(dayHemiSky).lerp(nightHemiSky, nightMix);
    hemiLight.groundColor.copy(dayHemiGround).lerp(nightHemiGround, nightMix).lerp(sunset, dusk * 0.45);
    hemiLight.intensity = THREE.MathUtils.lerp(0.95, 0.24, nightMix);

    // Fade studio lighting as the camera descends from the floating lettering.
    const studio = THREE.MathUtils.smoothstep(cam.position.y, SEA_LEVEL + 6, -1);
    keyLight.color.copy(dayKeyCol).lerp(nightKeyCol, nightMix);
    keyLight.intensity = THREE.MathUtils.lerp(1.65, 0.85, nightMix) * studio;
    keyLight.shadow.autoUpdate = studio > 0;

    lightDirScratch.copy(sky.sunDir).lerp(sky.moonDir, nightMix).normalize();
    coastSunLight.position.set(
      ISLAND_CENTER.x + lightDirScratch.x * 42,
      SEA_LEVEL + Math.max(0.15, lightDirScratch.y) * 42,
      ISLAND_CENTER.y + lightDirScratch.z * 42
    );
    coastSunLight.color.copy(dayCoastCol).lerp(nightCoastCol, nightMix).lerp(sunset, dusk);
    coastSunLight.intensity = THREE.MathUtils.lerp(2.65, 0.78, nightMix) * (1 - dusk * 0.25);

    fillLight.intensity = THREE.MathUtils.lerp(0.95, 0.16, nightMix) * (0.12 + 0.88 * studio);
    rimLight.color.copy(dayRimCol).lerp(nightRimCol, nightMix);
    rimLight.intensity = THREE.MathUtils.lerp(1.35, 0.85, nightMix) * (0.15 + 0.85 * studio);
    underGlow.intensity = THREE.MathUtils.lerp(1.8, 1.45, nightMix);
    scene.environmentIntensity = THREE.MathUtils.lerp(0.54 + studio * 0.46, 0.14, nightMix);
    renderer.toneMappingExposure = THREE.MathUtils.lerp(0.98 + studio * 0.16, 1.14, nightMix) - dusk * 0.08;
  };

  const dispose = () => {
    controls.dispose();
    sky.dispose();
    ocean.dispose();
    island.dispose();
    studioTarget?.dispose();
    draw?.dispose();
    renderer.dispose();
    if (renderer.domElement.parentNode === container) {
      container.removeChild(renderer.domElement);
    }
  };

  return {
    renderer, software,
    renderFrame(time,night,lightweight) {
      if (software || lightweight) {
        draw ??= createSoftwareDraw();
        draw.render(renderer,scene,camera,time,night);
      } else renderer.render(scene,camera);
    },
    setWorldDetail(level) {
      if (level > 0) loadStudio();
      renderer.shadowMap.enabled = !software && level > 0;
      const budget = detailBudget(level);
      ocean.setDetail(level, budget.fineWaves);
      sky.setDetail(budget.nebula);
      island.setDetail(budget);
    },
    scene,
    camera,
    controls,
    islandMesh: island.terrainMesh,
    cityGroup: island.cityGroup,
    trafficSystem: island.trafficSystem,
    villageTargets: island.villageTargets,
    toggleVillageDetails: island.toggleVillageDetails,
    updateSky,
    dispose,
  };
}

/**
 * Adjusts camera distance so the entire word remains comfortably framed
 * across desktop, tablet, and mobile viewports.
 */
export function frameWordForViewport(camera, controls, wordWidth, wordHeight) {
  const fovRad = THREE.MathUtils.degToRad(camera.fov);
  const aspect = Math.max(camera.aspect, 0.35);

  const padding = aspect < 1 ? 1.22 : 1.16;
  const distForWidth = (wordWidth * 0.5 * padding) / (Math.tan(fovRad * 0.5) * aspect);
  const distForHeight = (wordHeight * 0.5 * 1.8) / Math.tan(fovRad * 0.5);
  const targetDist = Math.max(distForWidth, distForHeight, 8.5);

  // Preserve current viewing direction while updating distance
  const dir = new THREE.Vector3()
    .subVectors(camera.position, controls.target)
    .normalize();
  if (dir.lengthSq() < 0.0001) {
    dir.set(0, 0.1, 1).normalize();
  }

  camera.position.copy(controls.target).addScaledVector(dir, targetDist);
  controls.maxDistance = Math.max(26, targetDist * 1.9);
  controls.update();
}
