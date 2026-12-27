/**
 * Public A2A (Agent-to-Agent) Discovery & Task Delegation Registry.
 * - Stores public Agent Cards (identity, skills, provider/endpoint, security).
 * - Handles admission verification for new agents entering the 3D world.
 * - Routes A2A messages & task delegations WITHOUT exposing private agent memory.
 */

export class A2ARegistry {
  constructor({ onEvent } = {}) {
    this.cards = new Map();
    this.tasks = new Map();
    this.onEvent = onEvent || null;
    this.onAgentAdmitted = null;
    this._taskSeq = 1;
  }

  /**
   * Validates an Agent Card and admits a verified agent into the public directory.
   */
  requestAdmission(rawCard) {
    if (!rawCard || !rawCard.id || !rawCard.name || !Array.isArray(rawCard.skills) || rawCard.skills.length === 0) {
      return { ok: false, reason: 'Invalid Agent Card: id, name, and skills[] are required.' };
    }

    const sec = rawCard.security || { authType: 'verified-local', tokenRequired: false };
    if (sec.tokenRequired && !sec.tokenValid) {
      return { ok: false, reason: `Admission denied for ${rawCard.name}: security token missing.` };
    }

    const card = {
      id: String(rawCard.id),
      name: String(rawCard.name),
      role: String(rawCard.role || 'Autonomous Explorer'),
      provider: String(rawCard.provider || 'Ollama (qwen2.5:3b)'),
      endpoint: String(rawCard.endpoint || `local://a2a/${rawCard.id}`),
      version: String(rawCard.version || '1.0.0'),
      description: String(rawCard.description || ''),
      skills: rawCard.skills.map((s) => ({
        id: String(s.id || s),
        name: String(s.name || s),
        tags: Array.isArray(s.tags) ? s.tags : [],
      })),
      capabilities: {
        streaming: Boolean(rawCard.capabilities?.streaming),
        taskDelegation: rawCard.capabilities?.taskDelegation !== false,
      },
      security: sec,
      verified: true,
      admittedAt: Date.now(),
      status: 'online',
      currentActivity: 'Entering world',
      location: { x: 0, z: -10 },
    };

    const isNew = !this.cards.has(card.id);
    this.cards.set(card.id, card);

    if (this.onEvent) {
      this.onEvent(`[A2A Registry] Admitted & verified ${card.name} (${card.provider}) — skills: ${card.skills.map((s) => s.id).join(', ')}`);
    }
    if (isNew && this.onAgentAdmitted) {
      this.onAgentAdmitted(card, rawCard);
    }
    return { ok: true, card };
  }

  /**
   * Updates public presence (location & high-level activity) without exposing private thoughts/memory.
   */
  updatePresence(agentId, { activity, x, z, status = 'online' }) {
    const card = this.cards.get(agentId);
    if (!card) return;
    if (activity) card.currentActivity = activity;
    if (typeof x === 'number' && typeof z === 'number') {
      card.location.x = Number(x.toFixed(1));
      card.location.z = Number(z.toFixed(1));
    }
    card.status = status;
  }

  /**
   * Discovers other verified agents in the world, optionally filtered by skill tag or id.
   */
  discoverAgents(excludeId = null, skillFilter = null) {
    const results = [];
    for (const card of this.cards.values()) {
      if (excludeId && card.id === excludeId) continue;
      if (skillFilter) {
        const q = skillFilter.toLowerCase();
        const matches = card.skills.some(
          (s) => s.id.toLowerCase().includes(q) || s.tags.some((t) => t.toLowerCase().includes(q))
        );
        if (!matches) continue;
      }
      results.push({
        id: card.id,
        name: card.name,
        role: card.role,
        provider: card.provider,
        endpoint: card.endpoint,
        skills: card.skills.map((s) => s.id),
        currentActivity: card.currentActivity,
        location: { ...card.location },
      });
    }
    return results;
  }

  /**
   * Sends a direct A2A message from one agent to another without sharing internal memory.
   */
  sendMessage(fromId, toId, text, intent = 'chat') {
    const fromCard = this.cards.get(fromId);
    const toCard = this.cards.get(toId);
    if (!fromCard || !toCard) return { ok: false, reason: 'Agent not found in registry.' };

    const msg = {
      id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      fromId,
      fromName: fromCard.name,
      toId,
      toName: toCard.name,
      intent,
      text: String(text).slice(0, 180),
      timestamp: Date.now(),
    };
    if (this.onEvent) {
      this.onEvent(`[A2A ${fromCard.name} → ${toCard.name}] ${msg.text}`);
    }
    return { ok: true, message: msg };
  }

  /**
   * Creates an A2A delegated task between two agents (submitted -> working -> completed/rejected).
   */
  delegateTask(fromId, toId, { skillId, summary, payload = {} }) {
    const fromCard = this.cards.get(fromId);
    const toCard = this.cards.get(toId);
    if (!fromCard || !toCard) return { ok: false, reason: 'Target agent not in registry.' };

    const taskId = `task_${this._taskSeq++}`;
    const task = {
      id: taskId,
      fromId,
      fromName: fromCard.name,
      toId,
      toName: toCard.name,
      skillId,
      summary,
      payload,
      state: 'submitted',
      result: null,
      createdAt: Date.now(),
    };
    this.tasks.set(taskId, task);

    if (this.onEvent) {
      this.onEvent(`[A2A Task ${taskId}] ${fromCard.name} delegated "${summary}" (${skillId}) to ${toCard.name}`);
    }
    return { ok: true, task };
  }

  completeTask(taskId, state, resultSummary) {
    const task = this.tasks.get(taskId);
    if (!task) return;
    task.state = state; // 'completed' | 'rejected'
    task.result = resultSummary;
    if (this.onEvent) {
      this.onEvent(`[A2A Task ${taskId}] ${task.toName} ${state}: ${resultSummary}`);
    }
  }

  getAllCards() {
    return Array.from(this.cards.values());
  }
}
