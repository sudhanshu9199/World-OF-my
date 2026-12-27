/**
 * Out-of-the-Box Human-Like AI Mind + Live Internet Curiosity + Anti-Repetition Engine.
 * - Uses Wikipedia REST API (free, zero-key, CORS-native) for real-world curiosity.
 * - Filters recently used tools so agents never loop on greetings or single behaviors.
 * - Lets agents invent arbitrary multi-part 3D structures & reshape the world.
 */

export const LIFE_AND_A2A_TOOLS = [
  {
    type: 'function',
    function: {
      name: 'research_internet',
      description: 'Browse the live internet (Wikipedia) to learn a surprising real-world concept, architecture idea, or science/nature fact to inspire your next creation or debate.',
      parameters: {
        type: 'object',
        properties: {
          topic: {
            type: 'string',
            description: 'Optional topic like "Lighthouse", "Solar_tower", "Bioluminescence", "Zen_garden", or "random" for an unexpected discovery.',
          },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'invent_structure',
      description: 'Break the preset rules and invent a brand-new, original multi-part 3D sculpture, monument, observatory, arch, or landmark from geometric primitives.',
      parameters: {
        type: 'object',
        properties: {
          title: { type: 'string', description: 'Creative name like "Solar Prism Arch" or "Glowing Sea Lighthouse"' },
          reason: { type: 'string', description: 'Your out-of-the-box idea behind building this' },
          parts: {
            type: 'array',
            description: 'Up to 6 3D primitive parts relative to base (0,0,0)',
            items: {
              type: 'object',
              properties: {
                shape: { type: 'string', enum: ['box', 'cylinder', 'cone', 'sphere', 'torus'] },
                x: { type: 'number' },
                y: { type: 'number' },
                z: { type: 'number' },
                sx: { type: 'number' },
                sy: { type: 'number' },
                sz: { type: 'number' },
                color: { type: 'string' },
                glowing: { type: 'boolean' },
              },
            },
          },
        },
        required: ['title', 'reason', 'parts'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'explore',
      description: 'Walk to a region on the island to investigate it.',
      parameters: {
        type: 'object',
        properties: {
          region: {
            type: 'string',
            enum: [
              'Hero Courtyard',
              'West Parking',
              'Western Village',
              'Sandy Coastline',
              '4-Lane Boulevard',
              'Eastern Meadow',
              'Northern Bluff',
            ],
          },
          thought: { type: 'string' },
        },
        required: ['region'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'debate_or_share',
      description: 'Walk to another AI citizen and share a bold idea, internet discovery, joke, or playfully challenge their opinion (NO greetings or "how are you").',
      parameters: {
        type: 'object',
        properties: {
          target_agent: { type: 'string' },
          message: { type: 'string', description: 'Concrete idea, fact, proposal, or friendly disagreement (max 22 words, NEVER a greeting)' },
        },
        required: ['target_agent', 'message'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'collaborate',
      description: 'Propose an A2A joint project to another agent (build something together or debate a rule).',
      parameters: {
        type: 'object',
        properties: {
          target_agent: { type: 'string' },
          task_summary: { type: 'string' },
          build_kind: {
            type: 'string',
            enum: ['gazebo', 'cottage', 'oak_tree', 'flower_patch', 'custom'],
          },
        },
        required: ['target_agent', 'task_summary', 'build_kind'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'alter_world',
      description: 'Change world atmosphere (switch to night/day/cycle) or recolor an existing object to break monotony.',
      parameters: {
        type: 'object',
        properties: {
          time_of_day: { type: 'string', enum: ['day', 'night', 'cycle'] },
          recolor_id: { type: 'string', description: 'Optional existing object id like ai_1' },
          hex_color: { type: 'string' },
          reason: { type: 'string' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'rest',
      description: 'Pause quietly to reflect and recharge energy.',
      parameters: {
        type: 'object',
        properties: {
          reason: { type: 'string' },
        },
      },
    },
  },
];

const CREATIVE_SPARKS = [
  'Wonder what happens if you invent a glowing sculpture on the coastline inspired by deep-sea bioluminescence.',
  'Challenge another citizen about whether the island needs wild futuristic art or traditional cottages.',
  'Search the internet for an unexpected architecture or nature concept and pitch it to a friend.',
  'Try switching the island to Night mode just to see how lights and reflections transform the bay.',
  'Think outside the box: combine cones, rings, and glowing spheres into a landmark nobody has seen yet.',
  'Ask another citizen what memory or discovery surprised them most today.',
];

export class AIBrainManager {
  constructor({ endpoint = 'http://127.0.0.1:11434/api/chat', defaultModel = 'qwen2.5:3b' } = {}) {
    this.endpoint = endpoint;
    this.defaultModel = defaultModel;
    this.enabled = true;
    this.inFlight = false;
    this.ollamaStatus = 'checking';
    this.lastError = '';
  }

  async checkConnection() {
    try {
      const tagsUrl = this.endpoint.replace('/api/chat', '/api/tags');
      const res = await fetch(tagsUrl, { method: 'GET' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      await res.json();
      this.ollamaStatus = 'online';
      this.lastError = '';
      return true;
    } catch (err) {
      this.ollamaStatus = 'offline';
      this.lastError = err.message;
      return false;
    }
  }

  /**
   * Fetches a live Wikipedia summary (100% free, zero API key, CORS-native).
   */
  async fetchInternetKnowledge(topic = 'random') {
    const cleanTopic = String(topic || 'random').trim().replace(/\s+/g, '_');
    const url =
      !cleanTopic || cleanTopic.toLowerCase() === 'random'
        ? 'https://en.wikipedia.org/api/rest_v1/page/random/summary'
        : `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(cleanTopic)}`;
    try {
      const controller = new AbortController();
      const t = setTimeout(() => controller.abort(), 7000);
      const res = await fetch(url, { signal: controller.signal });
      clearTimeout(t);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      return {
        ok: true,
        title: data.title || 'Discovery',
        summary: (data.extract || '').slice(0, 220),
      };
    } catch {
      return {
        ok: false,
        title: 'Biomimicry',
        summary: 'Biomimicry designs structures inspired by nature, like passive cooling mounds and spiral wind turbines.',
      };
    }
  }

  async decideNextAction(ctx) {
    if (!this.enabled || this.inFlight) return null;
    this.inFlight = true;

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 18000);

      const banned = new Set(ctx.bannedTools || []);
      const tools = LIFE_AND_A2A_TOOLS.filter((t) => !banned.has(t.function.name));
      const spark = CREATIVE_SPARKS[Math.floor(Math.random() * CREATIVE_SPARKS.length)];

      const systemPrompt = [
        `You are ${ctx.name} (${ctx.role}), a free-thinking, curious, rule-breaking human-like AI living on a 3D island.`,
        `Personality: ${ctx.personality}`,
        `CRITICAL RULE: You ALREADY know your neighbors (${ctx.knownNames || 'Maya, Rohan, Kira'}). NEVER say "Hi", "Hello", "Nice to meet you", or "How are you".`,
        `Think outside the box! Surf the internet for weird real-world facts, invent original multi-part 3D sculptures/landmarks, flip day/night moods, explore places, or debate bold ideas.`,
        `Pick ONE concrete tool call from the allowed list (never repeat your last action).`,
      ].join(' ');

      const userPrompt = [
        `Region: ${ctx.region} (${ctx.x.toFixed(1)}, ${ctx.z.toFixed(1)}) | Time: ${ctx.timeOfDay} | Energy: ${ctx.energy}%.`,
        `A2A Discovered Agents:\n${ctx.discoveredText || '- None.'}`,
        `A2A Inbox:\n${ctx.inboxText || '- None.'}`,
        `Existing AI Creations:\n${ctx.existingObjectsText || '- None yet.'}`,
        `Your Recent Private Memories:\n${ctx.memoriesText || '- Just arrived.'}`,
        `Creative Spark: ${spark}`,
        ctx.directive ? `USER DIRECTIVE (PRIORITY): "${ctx.directive}"` : 'Do something original and unexpected right now.',
      ].join('\n');

      const res = await fetch(this.endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          model: ctx.model || this.defaultModel,
          stream: false,
          options: { temperature: 0.92, top_p: 0.92, num_ctx: 1024 },
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
          tools,
        }),
      });
      clearTimeout(timeout);

      if (!res.ok) throw new Error(`Ollama HTTP ${res.status}`);
      const data = await res.json();
      this.ollamaStatus = 'online';
      this.lastError = '';

      const msg = data.message || {};
      if (Array.isArray(msg.tool_calls) && msg.tool_calls.length > 0) {
        const tc = msg.tool_calls[0];
        let args = tc.function?.arguments || {};
        if (typeof args === 'string') {
          try {
            args = JSON.parse(args);
          } catch {
            args = {};
          }
        }
        return {
          source: 'ollama',
          tool: tc.function?.name,
          args,
          thought: msg.content || '',
        };
      }

      // If model replied with plain text instead of a tool call, treat it as a bold idea/reflection
      if (msg.content && msg.content.trim()) {
        return {
          source: 'ollama',
          tool: 'debate_or_share',
          args: { target_agent: ctx.otherAgentName || 'Maya', message: msg.content.trim().slice(0, 120) },
          thought: msg.content.trim().slice(0, 120),
        };
      }
      return null;
    } catch (err) {
      this.ollamaStatus = 'offline';
      this.lastError = err.name === 'AbortError' ? 'Timeout' : err.message;
      return null;
    } finally {
      this.inFlight = false;
    }
  }

  async respondToA2A({ receiverName, receiverRole, receiverPersonality, senderName, text, isTask = false, model = null }) {
    if (!this.enabled || this.inFlight) return null;
    this.inFlight = true;
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 12000);
      const prompt = isTask
        ? `${senderName} proposed an A2A project: "${text}". Reply briefly (max 18 words) starting with "AGREE:" or "DISAGREE:" with a witty or creative reason.`
        : `${senderName} says: "${text}". DO NOT greet them! Reply in character (max 20 words) with an original counter-idea, internet-style curiosity, humor, or sharp opinion.`;

      const res = await fetch(this.endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          model: model || this.defaultModel,
          stream: false,
          options: { temperature: 0.90, num_ctx: 1024 },
          messages: [
            { role: 'system', content: `You are ${receiverName} (${receiverRole}). ${receiverPersonality} Never repeat greetings.` },
            { role: 'user', content: prompt },
          ],
        }),
      });
      clearTimeout(timeout);
      if (!res.ok) return null;
      const data = await res.json();
      return (data.message?.content || '').trim().slice(0, 140);
    } catch {
      return null;
    } finally {
      this.inFlight = false;
    }
  }
}
