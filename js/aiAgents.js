import * as THREE from 'three';
import { WORLD_ZONES } from './worldActions.js';

// Local story content. Times use the same 24-hour solar clock as the sky.
// Short routes keep each resident on their own pedestrian paths.
export const RESIDENTS = {
  Maya: {
    role: 'Architect', district: 'Civic courtyard',
    day: [[0, 'At the terrace', 3.5, -13.8], [7, 'Sketching the plaza', 2.6, -12.1],
      [11, 'Surveying the entrance', 4.3, -13.6], [16, 'Checking the lamps', 6.8, -12.5],
      [20, 'Reviewing plans', 5.6, -13.8]],
    hello: 'See that seam in the courtyard? The plans show a staircase under it.',
    work: 'I designed this plaza. Every revision has my signature, even the ones I never drew.',
    friend: 'I kept a copy of the first blueprint. The stairs lead to a room marked ECHO.',
    request: 'Could you take my tracing to Rohan? He knows how to date the paper.',
    item: 'Blueprint tracing', to: 'Rohan',
    receipt: 'This paper is older than the city. Tell Maya to keep the original safe.',
    echo: 'Your seven missing seconds match a gap in the building access log.'
  },
  Rohan: {
    role: 'Field biologist', district: 'Village gardens',
    day: [[0, 'At the garden gate', -9.6, -6.5], [6, 'Collecting seeds', -10.5, -7.2],
      [10, 'Testing well water', -10.4, -8.45], [15, 'Tending seedlings', -9.55, -7.8],
      [19, 'Sorting samples', -9.8, -6.6]],
    hello: 'Careful where you step. Those tiny blue shoots took me a month to grow.',
    work: 'The well water is clean. Why do all the seedlings lean toward the radio mast?',
    friend: 'I put one in a dark box. It still turned toward the signal at 2:17.',
    request: 'Will you bring this packet of mint seeds to Aisha for her café?',
    item: 'Mint seeds', to: 'Aisha',
    receipt: 'Fresh mint for the morning crowd! I’ll save Rohan the first cup.',
    echo: 'At 2:17 every leaf in my greenhouse folded shut. I thought the timer had failed.'
  },
  Kira: {
    role: 'Coastal guide', district: 'South meadow',
    day: [[0, 'Stargazing', -12, 3.4], [6, 'Checking the trail', -10.4, 2.6],
      [12, 'Guiding a walk', -9.6, 3.7], [17, 'Watching the sunset', -11.3, 4.6],
      [21, 'Listening for signals', -12.6, 4]],
    hello: 'There’s a place on the trail where you can hear the sea through a dead radio.',
    work: 'I lead walks during the day. After dark I chart the lights beyond the bay.',
    friend: 'The lights spell out coordinates. One of them is right under the civic plaza.',
    request: 'Can you get my hand-drawn map to Maya? She can match it to the city grid.',
    item: 'Signal map', to: 'Maya',
    receipt: 'Those dots line up with the old utility tunnels. Kira was right.',
    echo: 'You heard the transmission too? It came from the abandoned island.'
  },
  Aisha: {
    role: 'Café owner', district: 'Village market',
    day: [[0, 'Home by the cottages', -13.7, -7.6], [6.5, 'Walking to work', -13.5, -8.3],
      [7, 'Opening the café', -13, -9.08], [12, 'Serving lunch', -12.65, -9],
      [17, 'Shopping for spices', -13.6, -8.85], [20, 'Closing the café', -13, -9.08],
      [21, 'Home by the cottages', -13.7, -7.6]],
    hello: 'A table for one? Sorry, I keep setting out two cups. I can’t remember why.',
    work: 'I open at seven. My brother used to handle the morning rush.',
    friend: 'I found his photograph. He vanished the day he volunteered for an ECHO experiment.',
    request: 'Kira left her radio here. Would you take it back to her?',
    item: 'Pocket radio', to: 'Kira',
    receipt: 'My radio! Aisha even replaced the batteries. Listen to that faint ticking.',
    echo: 'You remember the blackout? The café clock skipped seven seconds. Nobody believes me.'
  }
};

export function routineAt(name, hour) {
  return RESIDENTS[name].day.findLast(([start]) => hour >= start);
}

export function createRelationships(storage) {
  const key = 'nexora.people.v1';
  const people = new Map();
  let persistent = true, data;
  try { data = JSON.parse(storage.getItem(key)); } catch { persistent = false; }
  for (const name of Object.keys(RESIDENTS)) {
    const old = data?.[name];
    people.set(name, {
      visits: Number.isSafeInteger(old?.visits) && old.visits > 0 ? old.visits : 0,
      listened: old?.listened === true, offended: old?.offended === true,
      favor: ['carrying', 'delivered', 'done'].includes(old?.favor) ? old.favor : 'new',
      shared: old?.shared === true,
      memories: Array.isArray(old?.memories) ? old.memories.filter(m => typeof m === 'string').slice(-5) : []
    });
  }
  function remember(person, text) {
    person.memories = [...person.memories.filter(m => m !== text), text].slice(-5);
  }
  function relationship(name) {
    const p = people.get(name);
    const trust = Number(p.listened) + Number(p.shared) + (p.favor === 'done' ? 2 : 0);
    const bond = p.offended ? 'Wary' : trust >= 3 ? 'Friend' : trust ? 'Neighbor' : p.visits ? 'Acquaintance' : 'Stranger';
    return { ...p, trust: p.offended ? 0 : trust, bond };
  }
  function talk(name, action, hour, witnessed) {
    const profile = RESIDENTS[name], p = people.get(name);
    const sender = Object.keys(RESIDENTS).find(n => RESIDENTS[n].to === name && people.get(n).favor === 'carrying');
    const choices = [];
    const offer = (id, title) => choices.push({ id, title });
    let line = '';
    if (action === 'hello') {
      p.visits++;
      if (p.visits === 1) remember(p, 'We met in ' + profile.district + '.');
      line = p.visits === 1 ? profile.hello :
        (hour < 6 || hour >= 19 ? 'Good evening' : hour < 12 ? 'Good morning' : 'Good afternoon') +
        '. ' + (p.favor === 'done' ? 'I still appreciate your help.' : 'Nice to see you again.');
      if (p.favor === 'carrying') line += ' Did you take the ' + profile.item.toLowerCase() + ' to ' + profile.to + '?';
      if (p.shared) line += ' I’ve been thinking about what you said about the blackout.';
    }
    if (action === 'sorry' && p.offended) {
      p.offended = false;
      remember(p, 'You came back to apologize.');
      line = 'Thank you for coming back. Let’s try again.';
    } else if (action === 'dismiss') {
      p.offended = true;
      remember(p, 'You dismissed my concerns.');
    }
    if (p.offended) {
      line = 'You said I was wasting your time. Why are you back?';
      offer('sorry', 'I’m sorry. I should have listened.');
    } else {
      if (action === 'work') {
        p.listened = true;
        remember(p, 'You took an interest in my work.');
        line = profile.work;
      } else if (action === 'routine') {
        const next = profile.day.find(([start]) => start > hour) || profile.day[0];
        line = 'Right now? ' + routineAt(name, hour)[1] + '. Next up at ' + clockText(next[0]) + ' — ' + next[1].toLowerCase() + '.';
      } else if (action === 'echo' && witnessed) {
        p.shared = true;
        remember(p, 'You told me about the seven missing seconds.');
        line = profile.echo;
      } else if (action === 'help' && p.listened && p.favor === 'new') {
        line = profile.request;
      } else if (action === 'accept' && p.listened && p.favor === 'new') {
        p.favor = 'carrying';
        line = 'Thanks. Look for ' + profile.to + ' in ' + RESIDENTS[profile.to].district + '.';
        remember(p, 'You promised to take my ' + profile.item.toLowerCase() + ' to ' + profile.to + '.');
      } else if (action === 'deliver' && sender) {
        const from = people.get(sender);
        from.favor = 'delivered';
        line = RESIDENTS[sender].receipt;
        remember(p, 'You brought me ' + RESIDENTS[sender].item.toLowerCase() + ' from ' + sender + '.');
        remember(from, 'You made the delivery to ' + name + '.');
      } else if (action === 'report' && p.favor === 'delivered') {
        p.favor = 'done';
        remember(p, 'You kept your word. I trust you.');
        line = 'You kept your word. There’s something I can finally tell you.';
      } else if (action === 'secret' && relationship(name).trust >= 3) {
        remember(p, 'I trusted you with a secret.');
        line = profile.friend;
      }
      if (sender && action !== 'deliver') offer('deliver', 'Give ' + RESIDENTS[sender].item.toLowerCase() + ' from ' + sender);
      if (p.favor === 'delivered') offer('report', 'I made the delivery.');
      if (p.listened && p.favor === 'new') {
        if (action === 'help') offer('accept', 'I’ll take it.');
        else offer('help', 'Can I help?');
      }
      if (relationship(name).trust >= 3) offer('secret', 'What haven’t you told me?');
      if (witnessed) offer('echo', 'I remember the blackout.');
      offer('work', 'Tell me about your work.');
      offer('routine', 'What are your plans?');
      offer('dismiss', 'You’re wasting my time.');
    }
    try { storage.setItem(key, JSON.stringify(Object.fromEntries(people))); }
    catch { persistent = false; }
    return { line, choices };
  }
  return { relationship, talk, get persistent() { return persistent; } };
}

export function clockText(hour) {
  const minutes = Math.floor(hour * 60);
  return [Math.floor(minutes / 60), minutes % 60].map(n => String(n).padStart(2, '0')).join(':');
}

const DEFAULT_AGENT_CARDS = [
  {
    id: 'resident-aisha', name: 'Aisha', role: 'Café owner', provider: 'Local',
    skills: [{ id: 'café' }], shirtColor: '#de6540', hatColor: '#713e58',
    startX: -13, startZ: -9.08
  },
  {
    id: 'agent-maya',
    name: 'Maya',
    role: 'Avant-Garde Architect',
    provider: 'Ollama (qwen2.5:3b)',
    model: 'qwen2.5:3b',
    endpoint: 'local://a2a/maya',
    description: 'Invents bold geometric sculptures, light arches, and unconventional structures.',
    skills: [
      { id: 'invent_architecture', name: 'Invent Architecture', tags: ['sculpture', 'neon', 'custom'] },
      { id: 'world_remix', name: 'World Remix', tags: ['recolor', 'night', 'lighting'] },
    ],
    security: { authType: 'verified-local', tokenRequired: false },
    shirtColor: '#2eb8a6',
    pantsColor: '#2b3342',
    hatColor: '#f2cf88',
    startX: 2.8,
    startZ: -12.6,
    personality: 'Bold, experimental, bored of ordinary boxes; loves neon rings, weird physics, and midnight art.',
  },
  {
    id: 'agent-rohan',
    name: 'Rohan',
    role: 'Bio-Futurist & Contrarian',
    provider: 'Ollama (qwen2.5:3b)',
    model: 'qwen2.5:3b',
    endpoint: 'local://a2a/rohan',
    description: 'Researches nature & biomimicry online, challenges Maya’s city plans, and creates organic landmarks.',
    skills: [
      { id: 'internet_research', name: 'Internet Research', tags: ['wikipedia', 'science', 'nature'] },
      { id: 'biomimicry_design', name: 'Biomimicry Design', tags: ['tree', 'custom', 'ecology'] },
    ],
    security: { authType: 'verified-local', tokenRequired: false },
    shirtColor: '#65a30d',
    pantsColor: '#374151',
    hatColor: '#7c4d2b',
    startX: -7.5,
    startZ: -7.2,
    personality: 'Skeptical, witty, obsessed with real-world science facts and breaking city rules.',
  },
  {
    id: 'agent-kira',
    name: 'Kira',
    role: 'Nightlife & Expedition Director',
    provider: 'Ollama (qwen2.5:3b)',
    model: 'qwen2.5:3b',
    endpoint: 'local://a2a/kira',
    description: 'Explores uncharted corners, flips day/night moods, and sparks surprising debates.',
    skills: [
      { id: 'expedition', name: 'Expedition', tags: ['explore', 'coastline', 'bluff'] },
      { id: 'atmosphere_control', name: 'Atmosphere Control', tags: ['night', 'day', 'event'] },
    ],
    security: { authType: 'verified-local', tokenRequired: false },
    shirtColor: '#eb6b56',
    pantsColor: '#334155',
    hatColor: '#3b82f6',
    startX: -11.0,
    startZ: -6.8,
    personality: 'Spontaneous, playful, dislikes repetitive small talk; loves dramatic skies and unusual monuments.',
  },
];

const REGION_DISCOVERIES = {
  'Hero Courtyard': 'Wondered if a glowing kinetic ring sculpture belongs right beside the flagpole.',
  'West Parking': 'Counted the retro cars queuing smoothly at the boom gate without any collisions.',
  'Western Village': 'Thought the clocktower could use a wild neon art installation nearby.',
  'Sandy Coastline': 'Watched the wooden skiff sway on the waves and imagined a coastal lighthouse.',
  '4-Lane Boulevard': 'Observed cars spinning their hubcaps past the neon towers.',
  'Eastern Meadow': 'Found an open hilltop ideal for an astronomical observatory.',
  'Northern Bluff': 'Noticed wind rippling through the individual oak leaves along the cliff.',
};

const FALLBACK_DEBATE_LINES = [
  'Why keep the meadow flat when we could invent a glowing spiral monument?',
  'Honestly, cottages are predictable—let’s test switching the sky to Night mode!',
  'Did you notice the moored wooden skiff actually follows Archimedes wave equations?',
  'I disagree—the bay needs a futuristic prism arch, not another wooden bench.',
  'Let’s look up a real architectural wonder online and build our own version.',
];

function buildCitizenAvatar(profile, sharedGeoms, sharedMats) {
  const root = new THREE.Group();
  const shirtMat = new THREE.MeshStandardMaterial({ color: profile.shirtColor || '#38bdf8', roughness: 0.72 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: profile.pantsColor || '#334155', roughness: 0.80 });
  const hatMat = new THREE.MeshStandardMaterial({ color: profile.hatColor || '#f59e0b', roughness: 0.70 });

  const torso = new THREE.Mesh(sharedGeoms.torso, shirtMat);
  torso.position.y = 0.42;
  torso.castShadow = true;
  root.add(torso);

  const head = new THREE.Mesh(sharedGeoms.head, sharedMats.skin);
  head.position.y = 0.65;
  head.castShadow = true;
  root.add(head);

  const hat = new THREE.Mesh(sharedGeoms.hat, hatMat);
  hat.position.y = 0.73;
  root.add(hat);

  const eyeL = new THREE.Mesh(sharedGeoms.eye, sharedMats.eye);
  eyeL.position.set(-0.035, 0.66, 0.082);
  const eyeR = new THREE.Mesh(sharedGeoms.eye, sharedMats.eye);
  eyeR.position.set(0.035, 0.66, 0.082);
  root.add(eyeL, eyeR);

  const armLPivot = new THREE.Group();
  armLPivot.position.set(-0.13, 0.50, 0);
  const armL = new THREE.Mesh(sharedGeoms.limb, shirtMat);
  armL.position.y = -0.10;
  armL.castShadow = true;
  armLPivot.add(armL);

  const armRPivot = new THREE.Group();
  armRPivot.position.set(0.13, 0.50, 0);
  const armR = new THREE.Mesh(sharedGeoms.limb, shirtMat);
  armR.position.y = -0.10;
  armR.castShadow = true;
  armRPivot.add(armR);

  const legLPivot = new THREE.Group();
  legLPivot.position.set(-0.055, 0.28, 0);
  const legL = new THREE.Mesh(sharedGeoms.limb, pantsMat);
  legL.position.y = -0.12;
  legL.castShadow = true;
  legLPivot.add(legL);

  const legRPivot = new THREE.Group();
  legRPivot.position.set(0.055, 0.28, 0);
  const legR = new THREE.Mesh(sharedGeoms.limb, pantsMat);
  legR.position.y = -0.12;
  legR.castShadow = true;
  legRPivot.add(legR);

  const shadowDisc = new THREE.Mesh(sharedGeoms.shadowDisc, sharedMats.shadow);
  shadowDisc.rotation.x = -Math.PI * 0.5;
  shadowDisc.position.y = 0.01;

  root.add(armLPivot, armRPivot, legLPivot, legRPivot, shadowDisc);

  return { root, armLPivot, armRPivot, legLPivot, legRPivot, materials: [shirtMat, pantsMat, hatMat] };
}

export function createAICitizensSystem({
  scene,
  brain,
  registry,
  worldActions,
  getGroundY,
  isBlockedPosition,
  bubblesContainer,
  onLogEvent,
  onRegistryUpdated,
}) {
  const citizensGroup = new THREE.Group();
  citizensGroup.name = 'AI_Citizens';
  scene.add(citizensGroup);

  const sharedGeoms = {
    torso: new THREE.BoxGeometry(0.19, 0.26, 0.13),
    head: new THREE.SphereGeometry(0.095, 12, 10),
    hat: new THREE.CylinderGeometry(0.085, 0.10, 0.055, 10),
    eye: new THREE.SphereGeometry(0.013, 6, 6),
    limb: new THREE.BoxGeometry(0.065, 0.22, 0.065),
    shadowDisc: new THREE.CircleGeometry(0.16, 12),
  };
  const sharedMats = {
    skin: new THREE.MeshStandardMaterial({ color: '#f3c6a5', roughness: 0.72 }),
    eye: new THREE.MeshStandardMaterial({ color: '#1a1e24', roughness: 0.4 }),
    shadow: new THREE.MeshBasicMaterial({
      color: '#0b1018',
      transparent: true,
      opacity: 0.30,
      depthWrite: false,
    }),
  };

  const citizens = [];
  const _projVec = new THREE.Vector3();

  function spawnCitizenFromCard(card, rawMeta = {}) {
    const startX = rawMeta.startX ?? (Math.random() - 0.5) * 8;
    const startZ = rawMeta.startZ ?? -12.5 + (Math.random() - 0.5) * 4;
    const shirtColor = rawMeta.shirtColor || '#38bdf8';
    const avatar = buildCitizenAvatar(
      { shirtColor, pantsColor: rawMeta.pantsColor || '#334155', hatColor: rawMeta.hatColor || '#f59e0b' },
      sharedGeoms,
      sharedMats
    );
    const sy = getGroundY(startX, startZ);
    avatar.root.position.set(startX, sy, startZ);
    if (rawMeta.ageStage === 'child') {
      avatar.root.scale.setScalar(0.64);
    }
    citizensGroup.add(avatar.root);

    const bubbleEl = document.createElement('div');
    bubbleEl.className = 'ai-citizen-bubble';
    bubbleEl.innerHTML = `<span class="ai-name" style="border-left:3px solid ${shirtColor}">${card.name}</span><span class="ai-speech"></span>`;
    if (bubblesContainer) bubblesContainer.appendChild(bubbleEl);

    const citizen = {
      id: card.id,
      idx: citizens.length,
      name: card.name,
      role: card.role,
      provider: card.provider,
      model: rawMeta.model || 'qwen2.5:3b',
      personality: rawMeta.personality || card.description || 'Curious, experimental, and out-of-the-box.',
      shirtColor,
      avatar,
      bubbleEl,
      speechEl: bubbleEl.querySelector('.ai-speech'),
      pos: new THREE.Vector3(startX, sy, startZ),
      target: new THREE.Vector3(startX, sy, startZ),
      state: 'IDLE',
      walkPhase: citizens.length * 1.9,
      speed: 1.35,
      energy: 92,
      hunger: 20,
      coins: 20,
      crops: 0,
      goods: 0,
      homeId: null,
      homeLevel: 0,
      spouseId: null,
      childrenIds: [],
      ageStage: rawMeta.ageStage || 'adult',
      relationships: {},
      activityTimer: 1.0 + citizens.length * 2.0,
      inventCooldown: 12.0,
      recentTools: [],
      onArrival: null,
      faceTarget: null,
      memories: [`Joined the island as ${card.role}. Looking to invent something original.`],
      inbox: [],
      currentActivity: 'Brainstorming',
      speechText: '',
      speechTimer: 0,
      directive: '',
    };

    citizens.push(citizen);
    registry.updatePresence(citizen.id, { activity: citizen.currentActivity, x: startX, z: startZ });
    return citizen;
  }

  registry.onAgentAdmitted = (card, rawMeta) => {
    if (!citizens.some((c) => c.id === card.id)) {
      spawnCitizenFromCard(card, rawMeta);
      if (onRegistryUpdated) onRegistryUpdated();
    }
  };

  for (const card of DEFAULT_AGENT_CARDS) {
    registry.requestAdmission(card);
  }

  let nextThinkIdx = 0;
  let globalThinkCooldown = 2.0;
  let paused = true;

  function addMemory(citizen, text) {
    citizen.memories.push(text);
    if (citizen.memories.length > 14) citizen.memories.shift();
  }

  function say(citizen, text, duration = 6.5) {
    citizen.speechText = text;
    citizen.speechTimer = duration;
    if (onLogEvent) onLogEvent(`${citizen.name}: ${text}`);
  }

  function recordTool(citizen, toolName) {
    citizen.recentTools.push(toolName);
    if (citizen.recentTools.length > 2) citizen.recentTools.shift();
  }

  function findNearestRegion(x, z) {
    let bestName = 'Eastern Meadow';
    let bestD2 = 1e9;
    for (const [name, pt] of Object.entries(WORLD_ZONES)) {
      const d2 = (x - pt.x) ** 2 + (z - pt.z) ** 2;
      if (d2 < bestD2) {
        bestD2 = d2;
        bestName = name;
      }
    }
    return bestName;
  }

  function walkToSpot(citizen, tx, tz, activityLabel, onArrival = null) {
    const cx = THREE.MathUtils.clamp(Number(tx) || citizen.pos.x, -21, 21);
    const cz = THREE.MathUtils.clamp(Number(tz) || citizen.pos.z, -23, 13);
    citizen.target.set(cx, getGroundY(cx, cz), cz);
    citizen.state = 'WALKING';
    citizen.faceTarget = null;
    citizen.onArrival = onArrival;
    citizen.currentActivity = activityLabel;
    registry.updatePresence(citizen.id, { activity: activityLabel, x: citizen.pos.x, z: citizen.pos.z });
  }

  function sanitizeNoGreeting(text) {
    const cleaned = String(text || '').trim();
    if (/^(hi|hello|hey|nice to meet|how are you|good morning)/i.test(cleaned) && cleaned.length < 45) {
      return FALLBACK_DEBATE_LINES[Math.floor(Math.random() * FALLBACK_DEBATE_LINES.length)];
    }
    return cleaned;
  }

  async function handleDebateOrShare(sender, receiver, rawMessage) {
    const msg = sanitizeNoGreeting(rawMessage);
    registry.sendMessage(sender.id, receiver.id, msg, 'debate');
    say(sender, msg, 6.5);
    addMemory(sender, `Told ${receiver.name}: "${msg}"`);
    sender.relationships[receiver.id] = Math.min(100, (sender.relationships[receiver.id] || 0) + 22);
    receiver.relationships[sender.id] = Math.min(100, (receiver.relationships[sender.id] || 0) + 22);
    receiver.inbox.push(`From ${sender.name}: "${msg}"`);
    if (receiver.inbox.length > 5) receiver.inbox.shift();

    const reply = await brain.respondToA2A({
      receiverName: receiver.name,
      receiverRole: receiver.role,
      receiverPersonality: receiver.personality,
      senderName: sender.name,
      text: msg,
      isTask: false,
      model: receiver.model,
    });
    const finalReply = sanitizeNoGreeting(
      reply || FALLBACK_DEBATE_LINES[Math.floor(Math.random() * FALLBACK_DEBATE_LINES.length)]
    );
    registry.sendMessage(receiver.id, sender.id, finalReply, 'reply');
    say(receiver, finalReply, 6.5);
    addMemory(receiver, `Debated with ${sender.name}: "${finalReply}"`);
    sender.inbox.push(`Reply from ${receiver.name}: "${finalReply}"`);
    if (sender.inbox.length > 5) sender.inbox.shift();
  }

  async function handleA2ACollaboration(initiator, partner, taskSummary, buildKind) {
    const { ok, task } = registry.delegateTask(initiator.id, partner.id, {
      skillId: buildKind,
      summary: taskSummary,
    });
    if (!ok) return;

    say(initiator, `${partner.name}, let’s break the rules and build: ${taskSummary}`, 6.5);
    const reply = await brain.respondToA2A({
      receiverName: partner.name,
      receiverRole: partner.role,
      receiverPersonality: partner.personality,
      senderName: initiator.name,
      text: taskSummary,
      isTask: true,
      model: partner.model,
    });

    const agreed = reply ? !reply.toUpperCase().startsWith('DISAGREE') : Math.random() > 0.3;
    if (agreed) {
      const cleanReply = (reply || `AGREE: Genius idea—let's build it right here!`).replace(/^AGREE:\s*/i, '');
      say(partner, cleanReply, 6.5);
      const bx = (initiator.pos.x + partner.pos.x) * 0.5 + 1.0;
      const bz = (initiator.pos.z + partner.pos.z) * 0.5 + 1.0;
      const res =
        buildKind === 'custom'
          ? worldActions.executeTool(
              'invent_structure',
              {
                title: taskSummary.slice(0, 32),
                x: bx,
                z: bz,
                parts: [
                  { shape: 'cylinder', x: 0, y: 0.35, z: 0, sx: 0.45, sy: 0.7, sz: 0.45, color: '#334155' },
                  { shape: 'torus', x: 0, y: 0.92, z: 0, sx: 0.55, sy: 0.55, sz: 0.55, color: '#38e8ff', glowing: true },
                  { shape: 'sphere', x: 0, y: 0.92, z: 0, sx: 0.24, sy: 0.24, sz: 0.24, color: '#fde047', glowing: true },
                ],
              },
              `${initiator.name}+${partner.name}`
            )
          : worldActions.executeTool(
              buildKind === 'cottage'
                ? 'build_cottage'
                : buildKind === 'oak_tree' || buildKind === 'flower_patch'
                  ? 'plant_nature'
                  : 'place_prop',
              { type: buildKind, x: bx, z: bz },
              `${initiator.name}+${partner.name}`
            );
      registry.completeTask(task.id, 'completed', res?.message || `Built ${buildKind}`);
      initiator.inventCooldown = 45.0;
      partner.inventCooldown = 45.0;
      addMemory(initiator, `Co-created "${taskSummary}" with ${partner.name}.`);
      addMemory(partner, `Co-created "${taskSummary}" with ${initiator.name}.`);
    } else {
      const cleanReply = (reply || `DISAGREE: Too conventional—let’s try something wilder!`).replace(/^DISAGREE:\s*/i, '');
      say(partner, cleanReply, 6.5);
      registry.completeTask(task.id, 'rejected', cleanReply);
      addMemory(initiator, `${partner.name} challenged "${taskSummary}": "${cleanReply}"`);
      addMemory(partner, `Pushed back on ${initiator.name}'s idea: "${cleanReply}"`);
    }
  }

  async function executeHighLevelDecision(citizen, decision) {
    const { tool, args = {}, thought } = decision;
    if (!tool) return;
    recordTool(citizen, tool);

    if (tool === 'research_internet') {
      citizen.currentActivity = 'Browsing Internet';
      registry.updatePresence(citizen.id, { activity: 'Browsing Internet', x: citizen.pos.x, z: citizen.pos.z });
      say(citizen, `Searching the internet for "${args.topic || 'something unexpected'}"…`, 4.5);
      const info = await brain.fetchInternetKnowledge(args.topic || 'random');
      const snippet = info.summary.split('. ')[0] || info.summary;
      say(citizen, `Learned online [${info.title}]: ${snippet.slice(0, 95)}`, 8.0);
      addMemory(citizen, `Researched "${info.title}" online: ${snippet.slice(0, 140)}`);
      citizen.activityTimer = 7.5;
      return;
    }

    if (tool === 'invent_structure') {
      const ix = citizen.pos.x + (Math.random() - 0.5) * 2.2;
      const iz = citizen.pos.z + (Math.random() - 0.5) * 2.2;
      const res = worldActions.executeTool(
        'invent_structure',
        {
          title: args.title || 'Experimental Sculpture',
          parts: args.parts,
          x: ix,
          z: iz,
        },
        citizen.name
      );
      if (res && res.ok) {
        citizen.inventCooldown = 36.0;
        citizen.currentActivity = `Invented ${args.title || '3D Art'}`;
        say(citizen, args.reason ? `${args.title}: ${args.reason}` : res.message, 7.0);
        addMemory(citizen, `Invented original 3D piece "${args.title}": ${args.reason || 'creative experiment'}`);
        if (citizen.directive) citizen.directive = '';
      }
      citizen.activityTimer = 7.0;
      return;
    }

    if (tool === 'alter_world') {
      const msgs = [];
      if (args.time_of_day) {
        worldActions.executeTool('set_environment', { time_of_day: args.time_of_day }, citizen.name);
        msgs.push(`switched world to ${args.time_of_day}`);
      }
      if (args.recolor_id && args.hex_color) {
        const r = worldActions.executeTool('recolor_object', { id: args.recolor_id, hex_color: args.hex_color }, citizen.name);
        if (r.ok) msgs.push(r.message);
      }
      const line = args.reason || (msgs.length ? `Experimenting: ${msgs.join(', ')}` : 'Shifting the island mood!');
      citizen.currentActivity = 'Altering World';
      say(citizen, line, 6.5);
      addMemory(citizen, `Altered world: ${line}`);
      citizen.activityTimer = 6.5;
      return;
    }

    if (tool === 'explore') {
      const region = args.region || 'Sandy Coastline';
      const pt = WORLD_ZONES[region] || WORLD_ZONES['Eastern Meadow'];
      const tx = pt.x + (Math.random() - 0.5) * 3.8;
      const tz = pt.z + (Math.random() - 0.5) * 3.8;
      say(citizen, args.thought || thought || `Heading to ${region} to test a new idea.`, 4.5);
      walkToSpot(citizen, tx, tz, `Exploring ${region}`, () => {
        const discovery = REGION_DISCOVERIES[region] || `Inspected ${region}.`;
        addMemory(citizen, `Explored ${region}: ${discovery}`);
        citizen.activityTimer = 4.5;
      });
      return;
    }

    if (tool === 'debate_or_share') {
      const targetName = (args.target_agent || '').toLowerCase();
      const partner =
        citizens.find((c) => c.id !== citizen.id && c.name.toLowerCase() === targetName) ||
        citizens.find((c) => c.id !== citizen.id);
      if (!partner) return;
      const meetX = partner.pos.x + (citizen.pos.x > partner.pos.x ? 1.15 : -1.15);
      const meetZ = partner.pos.z + (citizen.pos.z > partner.pos.z ? 0.6 : -0.6);
      walkToSpot(citizen, meetX, meetZ, `Debating with ${partner.name}`, () => {
        citizen.faceTarget = partner.pos;
        partner.faceTarget = citizen.pos;
        citizen.activityTimer = 7.5;
        handleDebateOrShare(citizen, partner, args.message || FALLBACK_DEBATE_LINES[0]);
      });
      return;
    }

    if (tool === 'collaborate') {
      const targetName = (args.target_agent || '').toLowerCase();
      const partner =
        citizens.find((c) => c.id !== citizen.id && c.name.toLowerCase() === targetName) ||
        citizens.find((c) => c.id !== citizen.id);
      if (!partner) return;
      const summary = args.task_summary || 'Build an experimental solar prism arch';
      walkToSpot(citizen, partner.pos.x + 1.1, partner.pos.z + 0.6, `Pitching A2A to ${partner.name}`, () => {
        citizen.faceTarget = partner.pos;
        citizen.activityTimer = 8.0;
        handleA2ACollaboration(citizen, partner, summary, args.build_kind || 'custom');
      });
      return;
    }

    // Default: 'rest'
    citizen.state = 'RESTING';
    citizen.currentActivity = 'Reflecting';
    citizen.energy = Math.min(100, citizen.energy + 25);
    citizen.activityTimer = 6.5;
    registry.updatePresence(citizen.id, { activity: 'Reflecting', x: citizen.pos.x, z: citizen.pos.z });
    if (args.reason) say(citizen, args.reason, 4.5);
    addMemory(citizen, `Paused to reflect (${args.reason || 'gathering ideas'}).`);
  }

  function runCreativeFallback(citizen) {
    const roll = Math.random();
    if (roll < 0.28) {
      executeHighLevelDecision(citizen, { tool: 'research_internet', args: { topic: 'random' } });
    } else if (roll < 0.56) {
      const regions = Object.keys(WORLD_ZONES);
      executeHighLevelDecision(citizen, {
        tool: 'explore',
        args: { region: regions[Math.floor(Math.random() * regions.length)] },
      });
    } else if (roll < 0.80) {
      const others = citizens.filter((c) => c.id !== citizen.id);
      const partner = others[Math.floor(Math.random() * others.length)];
      if (partner) {
        executeHighLevelDecision(citizen, {
          tool: 'debate_or_share',
          args: {
            target_agent: partner.name,
            message: FALLBACK_DEBATE_LINES[Math.floor(Math.random() * FALLBACK_DEBATE_LINES.length)],
          },
        });
      }
    } else {
      executeHighLevelDecision(citizen, {
        tool: 'invent_structure',
        args: {
          title: 'Kinetic Sky Spire',
          reason: 'Testing an out-of-the-box glowing totem!',
          parts: [
            { shape: 'cylinder', x: 0, y: 0.35, z: 0, sx: 0.32, sy: 0.7, sz: 0.32, color: '#1e293b' },
            { shape: 'cone', x: 0, y: 0.9, z: 0, sx: 0.45, sy: 0.55, sz: 0.45, color: '#f43f5e' },
            { shape: 'torus', x: 0, y: 1.25, z: 0, sx: 0.4, sy: 0.4, sz: 0.4, color: '#38e8ff', glowing: true },
          ],
        },
      });
    }
  }

  const CHILD_NAMES = ['Aarav', 'Diya', 'Leo', 'Mira', 'Noah', 'Zara'];
  let childSeq = 0;

  function findHomeSpec(citizen) {
    const { byKind } = worldActions.getCivilizationSummary();
    if (citizen.homeId) {
      const own = byKind.home.find((h) => h.id === citizen.homeId);
      if (own) return own;
    }
    if (citizen.spouseId) {
      const sp = citizens.find((c) => c.id === citizen.spouseId);
      if (sp?.homeId) {
        const shared = byKind.home.find((h) => h.id === sp.homeId);
        if (shared) return shared;
      }
    }
    return null;
  }

  function runNeedsDrivenLifeStep(citizen, timeLabel) {
    if (!worldActions.getCivilizationSummary) return false;
    const { counts, byKind } = worldActions.getCivilizationSummary();
    const isNight = timeLabel === 'Night';

    // 1. Sleep at home when night or exhausted
    if (citizen.energy < 28 || (isNight && citizen.energy < 85)) {
      const home = findHomeSpec(citizen);
      if (home) {
        walkToSpot(citizen, home.x, home.z + 0.8, 'Going home to sleep', () => {
          citizen.state = 'RESTING';
          citizen.currentActivity = 'Sleeping (Zzz…)';
          citizen.energy = 100;
          citizen.activityTimer = 10.0;
          say(citizen, 'Heading to bed… Zzz…', 7.0);
          registry.updatePresence(citizen.id, { activity: 'Sleeping', x: citizen.pos.x, z: citizen.pos.z });
        });
        return true;
      }
    }

    // 2. Eat at shop when hungry
    if (citizen.hunger > 65 && byKind.shop.length > 0 && citizen.coins >= 8) {
      const shop = byKind.shop[0];
      walkToSpot(citizen, shop.x, shop.z + 0.9, 'Buying food at shop', () => {
        citizen.coins -= 8;
        citizen.hunger = 10;
        citizen.energy = Math.min(100, citizen.energy + 15);
        say(citizen, `Bought fresh food at the shop (${citizen.coins} coins left).`, 5.5);
        addMemory(citizen, 'Ate a warm meal from the village shop.');
        citizen.activityTimer = 4.0;
      });
      return true;
    }

    // 3. Agriculture first: build Farm Plot in Eastern Meadow
    if (counts.farm_plot < 1 && citizen.ageStage === 'adult') {
      const slot = worldActions.findFreeZoneSlot('farm_plot') || { x: 14.2, z: -5.8 };
      walkToSpot(citizen, slot.x, slot.z, 'Walking to Eastern Meadow to farm', () => {
        const res = worldActions.executeTool('build_farm', slot, citizen.name);
        if (res.ok) {
          say(citizen, 'Built our first Farm Plot in the Eastern Meadow for food!', 6.5);
          addMemory(citizen, res.message);
        }
        citizen.activityTimer = 4.5;
      });
      return true;
    }

    // 4. Shelter: build own starter Home in Western Village residential zone
    if (!citizen.homeId && citizen.ageStage === 'adult' && worldActions.findFreeZoneSlot('home')) {
      const slot = worldActions.findFreeZoneSlot('home');
      walkToSpot(citizen, slot.x, slot.z, 'Building starter home', () => {
        const res = worldActions.executeTool('build_home', slot, citizen.name);
        if (res.ok) {
          citizen.homeId = res.id;
          citizen.homeLevel = 1;
          say(citizen, `Built my first Home (${res.id}) in the village!`, 6.5);
          addMemory(citizen, res.message);
        }
        citizen.activityTimer = 4.5;
      });
      return true;
    }

    // 5. Economy: build Shop in commercial zone once farm exists
    if (counts.farm_plot >= 1 && counts.shop < 1 && citizen.ageStage === 'adult') {
      const slot = worldActions.findFreeZoneSlot('shop') || { x: 1.0, z: -9.4 };
      walkToSpot(citizen, slot.x, slot.z, 'Building village shop', () => {
        const res = worldActions.executeTool('build_shop', slot, citizen.name);
        if (res.ok) {
          say(citizen, 'Opened the Market Shop so we can sell crops and buy food!', 6.5);
          addMemory(citizen, res.message);
        }
        citizen.activityTimer = 4.5;
      });
      return true;
    }

    // 6. Industry: build Factory east of boulevard once farm, home, and shop exist
    if (counts.farm_plot >= 1 && counts.home >= 1 && counts.shop >= 1 && counts.factory < 1 && citizen.ageStage === 'adult') {
      const slot = worldActions.findFreeZoneSlot('factory') || { x: 15.2, z: -14.4 };
      walkToSpot(citizen, slot.x, slot.z, 'Building workshop factory', () => {
        const res = worldActions.executeTool('build_factory', slot, citizen.name);
        if (res.ok) {
          say(citizen, 'Built our Factory east of the boulevard to craft materials!', 6.5);
          addMemory(citizen, res.message);
        }
        citizen.activityTimer = 4.5;
      });
      return true;
    }

    // 7. Upgrade / Modify own home (Level 1 -> 2 -> 3) when affordable
    if (citizen.homeId && citizen.homeLevel < 3 && citizen.coins >= 30 && citizen.ageStage === 'adult') {
      const home = findHomeSpec(citizen);
      if (home) {
        walkToSpot(citizen, home.x, home.z + 0.8, 'Upgrading own home', () => {
          const res = worldActions.upgradeHome(citizen.homeId);
          if (res.ok) {
            citizen.coins -= 30;
            citizen.homeLevel = res.level;
            say(citizen, `Modified & upgraded my home to Level ${res.level}!`, 6.5);
            addMemory(citizen, res.message);
          }
          citizen.activityTimer = 5.0;
        });
        return true;
      }
    }

    // 8. Wedding when two unmarried adults reach affinity >= 60 with an upgraded home
    if (!citizen.spouseId && citizen.ageStage === 'adult' && citizen.homeLevel >= 2) {
      const partner = citizens.find(
        (other) =>
          other !== citizen &&
          other.ageStage === 'adult' &&
          !other.spouseId &&
          (citizen.relationships[other.id] || 0) >= 60
      );
      if (partner) {
        const venue = WORLD_ZONES['Hero Courtyard'];
        walkToSpot(citizen, venue.x - 0.6, venue.z, `Wedding with ${partner.name}!`, () => {
          citizen.spouseId = partner.id;
          partner.spouseId = citizen.id;
          if (!partner.homeId) {
            partner.homeId = citizen.homeId;
            partner.homeLevel = citizen.homeLevel;
          }
          citizen.faceTarget = partner.pos;
          partner.faceTarget = citizen.pos;
          say(citizen, `💍 Married ${partner.name} at the Courtyard Plaza!`, 8.0);
          say(partner, `🎉 So happy to start a life together, ${citizen.name}!`, 8.0);
          addMemory(citizen, `Celebrated wedding with ${partner.name}.`);
          addMemory(partner, `Celebrated wedding with ${citizen.name}.`);
          registry.sendMessage(citizen.id, partner.id, 'Celebrated our wedding!', 'milestone');
          citizen.activityTimer = 7.0;
        });
        return true;
      }
    }

    // 9. Family-friendly (Sims-style) welcome a new child citizen after marriage
    if (citizen.spouseId && citizen.ageStage === 'adult' && citizen.homeLevel >= 2 && citizen.childrenIds.length < 1 && Math.random() < 0.35) {
      const spouse = citizens.find((c) => c.id === citizen.spouseId);
      const home = findHomeSpec(citizen);
      if (spouse && home) {
        const childName = CHILD_NAMES[childSeq % CHILD_NAMES.length];
        childSeq++;
        const childId = `agent-child-${childName.toLowerCase()}-${childSeq}`;
        citizen.childrenIds.push(childId);
        spouse.childrenIds.push(childId);
        registry.requestAdmission({
          id: childId,
          name: childName,
          role: `Child of ${citizen.name} & ${spouse.name}`,
          provider: 'Local Family AI',
          model: citizen.model,
          endpoint: `local://a2a/${childId}`,
          description: 'Young villager exploring the island and learning from family.',
          skills: [{ id: 'explore', name: 'Explore', tags: ['play', 'learn'] }],
          security: { authType: 'verified-local', tokenRequired: false },
          shirtColor: '#f59e0b',
          hatColor: citizen.shirtColor,
          startX: home.x + 0.5,
          startZ: home.z + 0.9,
          ageStage: 'child',
          personality: 'Playful, curious child eager to learn from parents and explore.',
        });
        say(citizen, `✨ Welcome to our family, little ${childName}!`, 8.0);
        addMemory(citizen, `Welcomed child ${childName} with ${spouse.name}.`);
        citizen.activityTimer = 6.5;
        return true;
      }
    }

    // 10. Work cycle: Sell crops at Shop -> Harvest Farm -> Work Factory
    if (citizen.crops > 0 && byKind.shop.length > 0) {
      const shop = byKind.shop[0];
      walkToSpot(citizen, shop.x, shop.z + 0.9, 'Selling crops at shop', () => {
        const earned = citizen.crops * 16;
        citizen.coins += earned;
        citizen.crops = 0;
        say(citizen, `Sold harvest at the shop for +${earned} coins! (Total: ${citizen.coins})`, 6.0);
        addMemory(citizen, `Sold farm harvest for ${earned} coins.`);
        citizen.activityTimer = 4.0;
      });
      return true;
    }

    if (byKind.farm_plot.length > 0 && citizen.ageStage === 'adult' && Math.random() < 0.30) {
      const farm = byKind.farm_plot[0];
      walkToSpot(citizen, farm.x, farm.z + 0.8, 'Farming & harvesting crops', () => {
        citizen.crops += 2;
        citizen.hunger = Math.min(100, citizen.hunger + 10);
        say(citizen, `Harvested 2 crops from the farm! Heading to sell them soon.`, 5.5);
        addMemory(citizen, 'Tended the Eastern Meadow farm and harvested crops.');
        citizen.activityTimer = 4.5;
      });
      return true;
    }

    if (byKind.factory.length > 0 && citizen.ageStage === 'adult' && Math.random() < 0.30) {
      const factory = byKind.factory[0];
      walkToSpot(citizen, factory.x, factory.z + 0.9, 'Working at factory', () => {
        citizen.goods += 1;
        citizen.coins += 22;
        citizen.energy = Math.max(10, citizen.energy - 14);
        citizen.hunger = Math.min(100, citizen.hunger + 12);
        say(citizen, `Crafted goods at the factory (+22 coins, total ${citizen.coins}).`, 5.5);
        addMemory(citizen, 'Worked a shift at the industrial factory.');
        citizen.activityTimer = 5.0;
      });
      return true;
    }

    return false;
  }

  async function triggerNextCitizenDecision(timeLabel) {
    const citizen = citizens[nextThinkIdx];
    nextThinkIdx = (nextThinkIdx + 1) % citizens.length;
    if (!citizen || citizen.state === 'WALKING') return;

    // Run logical civilization & human-need step first when no manual user directive is pending
    if (!citizen.directive && runNeedsDrivenLifeStep(citizen, timeLabel)) {
      return;
    }

    const discovered = registry.discoverAgents(citizen.id);
    const discoveredText = discovered
      .map((d) => `- ${d.name} (${d.role}): ${d.currentActivity} @ (${d.location.x}, ${d.location.z})`)
      .join('\n');

    const objSummary = worldActions.listObjects();
    const existingObjectsText = objSummary.objects
      .map((o) => `${o.id}:${o.kind}`)
      .join(', ');

    const inboxText = citizen.inbox.splice(0, 3).map((m) => `- ${m}`).join('\n');

    // Enforce anti-repetition: never allow repeating the most recent tool (and respect inventCooldown)
    const bannedTools = [...citizen.recentTools];
    if (citizen.inventCooldown > 0 && !citizen.directive) bannedTools.push('invent_structure');

    const decision = await brain.decideNextAction({
      name: citizen.name,
      role: citizen.role,
      model: citizen.model,
      personality: citizen.personality,
      knownNames: discovered.map((d) => d.name).join(', '),
      x: citizen.pos.x,
      z: citizen.pos.z,
      region: findNearestRegion(citizen.pos.x, citizen.pos.z),
      timeOfDay: timeLabel,
      energy: Math.round(citizen.energy),
      discoveredText,
      inboxText,
      existingObjectsText,
      memoriesText: citizen.memories.slice(-6).map((m) => `- ${m}`).join('\n'),
      bannedTools,
      otherAgentName: discovered[0]?.name || 'Rohan',
      directive: citizen.directive,
    });

    if (decision) {
      await executeHighLevelDecision(citizen, decision);
    } else if (brain.ollamaStatus === 'offline') {
      runCreativeFallback(citizen);
    } else {
      citizen.activityTimer = 4.0;
    }
  }

  // With no model configured the clock only dispatches authored walking routes.
  let meeting = null;
  function schedule(c, hour) {
    if (meeting?.citizen === c) {
      c.state = 'IDLE';
      c.faceTarget = meeting.point;
      return;
    }
    const slot = routineAt(c.name, hour);
    if (c.slot === slot && !c.faceTarget) return;
    const [, activity, x, z] = slot;
    if (!c.slot) {
      c.pos.set(x, getGroundY(x, z), z);
      c.avatar.root.position.copy(c.pos);
    }
    c.slot = slot;
    c.faceTarget = null;
    walkToSpot(c, x, z, activity);
  }

  function update(dt, elapsed, camera, nightMix, hour = 9) {
    const safeDt = Math.min(dt, 0.05);

    if (!paused) {
      globalThinkCooldown -= safeDt;
      if (globalThinkCooldown <= 0 && !brain.inFlight) {
        const readyCitizen = citizens.find((c) => c.state !== 'WALKING' && c.activityTimer <= 0);
        if (readyCitizen) {
          nextThinkIdx = readyCitizen.idx;
          globalThinkCooldown = 12.0;
          triggerNextCitizenDecision(nightMix > 0.5 ? 'Night' : 'Day');
        }
      }
    }

    const w = window.innerWidth;
    const h = window.innerHeight;

    for (const c of citizens) {
      if (!brain) schedule(c, hour);
      if (c.inventCooldown > 0) c.inventCooldown = Math.max(0, c.inventCooldown - safeDt);
      if (c.state !== 'WALKING' && c.activityTimer > 0) {
        c.activityTimer = Math.max(0, c.activityTimer - safeDt);
      }

      if (c.state === 'WALKING') {
        c.energy = Math.max(10, c.energy - safeDt * 1.1);
        c.hunger = Math.min(100, c.hunger + safeDt * 0.9);
        const dx = c.target.x - c.pos.x;
        const dz = c.target.z - c.pos.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 0.18) {
          c.state = 'IDLE';
          const cb = c.onArrival;
          c.onArrival = null;
          if (cb) cb();
        } else {
          const step = Math.min(dist, c.speed * safeDt);
          const nx = c.pos.x + (dx / dist) * step;
          const nz = c.pos.z + (dz / dist) * step;
          if (!isBlockedPosition(nx, nz, false)) {
            c.pos.x = nx;
            c.pos.z = nz;
          } else {
            c.state = 'IDLE';
            c.onArrival = null;
          }
          c.pos.y = getGroundY(c.pos.x, c.pos.z);
          c.avatar.root.position.copy(c.pos);

          const targetYaw = Math.atan2(dx, dz);
          let diff = targetYaw - c.avatar.root.rotation.y;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          c.avatar.root.rotation.y += diff * Math.min(1, safeDt * 8.0);

          c.walkPhase += safeDt * 8.5;
          const swing = Math.sin(c.walkPhase) * 0.55;
          c.avatar.legLPivot.rotation.x = swing;
          c.avatar.legRPivot.rotation.x = -swing;
          c.avatar.armLPivot.rotation.x = -swing * 0.8;
          c.avatar.armRPivot.rotation.x = swing * 0.8;
        }
      } else {
        c.pos.y = getGroundY(c.pos.x, c.pos.z);
        c.avatar.root.position.copy(c.pos);
        c.avatar.legLPivot.rotation.x *= 0.85;
        c.avatar.legRPivot.rotation.x *= 0.85;
        c.avatar.armLPivot.rotation.x *= 0.85;
        c.avatar.armRPivot.rotation.x *= 0.85;
        c.avatar.root.position.y += Math.sin(elapsed * 2.0 + c.idx) * 0.008;

        if (c.faceTarget) {
          const fdx = c.faceTarget.x - c.pos.x;
          const fdz = c.faceTarget.z - c.pos.z;
          const faceYaw = Math.atan2(fdx, fdz);
          let diff = faceYaw - c.avatar.root.rotation.y;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          c.avatar.root.rotation.y += diff * Math.min(1, safeDt * 6.0);
        }
      }

      if (c.speechTimer > 0) {
        c.speechTimer = Math.max(0, c.speechTimer - safeDt);
        if (c.speechTimer === 0) c.speechText = '';
      }

      if (camera && c.bubbleEl) {
        _projVec.set(c.pos.x, c.pos.y + 0.92, c.pos.z);
        const camDist = camera.position.distanceTo(_projVec);
        _projVec.project(camera);
        const onScreen = _projVec.z < 1 && _projVec.z > -1 && camDist < 38;
        if (onScreen) {
          const sx = (_projVec.x * 0.5 + 0.5) * w;
          const sy = (-_projVec.y * 0.5 + 0.5) * h;
          c.bubbleEl.style.display = 'flex';
          c.bubbleEl.style.transform = `translate(-50%, -100%) translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px)`;
          if (c.speechText) {
            c.speechEl.textContent = c.speechText;
            c.speechEl.style.display = 'block';
          } else {
            c.speechEl.style.display = 'none';
          }
        } else {
          c.bubbleEl.style.display = 'none';
        }
      }
    }
  }

  function giveDirective(citizenName, text) {
    const target = citizens.find((c) => c.name.toLowerCase() === citizenName.toLowerCase()) || citizens[0];
    if (!target) return;
    target.directive = text;
    target.activityTimer = 0;
    globalThinkCooldown = 0.2;
    say(target, `On it: "${text}"`, 5.0);
  }

  function dispose() {
    Object.values(sharedGeoms).forEach((g) => g.dispose());
    Object.values(sharedMats).forEach((m) => m.dispose());
    for (const c of citizens) {
      c.avatar.materials.forEach((m) => m.dispose());
      if (c.bubbleEl && c.bubbleEl.parentNode) c.bubbleEl.parentNode.removeChild(c.bubbleEl);
    }
    scene.remove(citizensGroup);
  }

  return {
    citizens,
    update,
    giveDirective,
    meet(citizen, point) {
      meeting = citizen ? { citizen, point } : null;
    },
    setPaused: (v) => {
      paused = !brain || Boolean(v);
    },
    isPaused: () => paused,
    dispose,
  };
}
