import './input.css';

export function createPlayerInput(keys, interact, toggleCar) {
  const hud = document.createElement('section');
  hud.id = 'player-controls';
  hud.hidden = true;
  hud.innerHTML = `
    <div class="stick" aria-label="Movement joystick"><i></i></div>
    <div class="actions">
      <button data-action="use">Use</button><button data-action="view">View</button>
      <button data-action="duck">Duck</button><button data-action="jump">Jump</button>
      <button data-action="run">Run</button>
    </div>
    <div class="pedals">
      <button data-pedal="reverse">Brake<br>Rev</button><button data-pedal="gas">Gas</button>
      <button data-pedal="hold">Park</button><button data-action="cam">View</button>
    </div>
    <div class="dashboard"><span></span><button data-action="car">Enter</button></div>
    <div class="hints drive-help">W/S · Gas / Brake / Reverse &nbsp; A/D · Steer &nbsp; Space · Handbrake &nbsp; C · View</div>
    <div class="hints">WASD · Move &nbsp; Drag · Look &nbsp; Shift · Sprint &nbsp; Space · Jump &nbsp; Q · Crouch &nbsp; C · View</div>
    <details><summary>Controls</summary>
      <label>Look speed <input type="range" min="0.4" max="2" step="0.1" value="1"></label>
      <label><input type="checkbox"> Left-handed</label>
    </details>`;
  document.body.append(hud);
  const dashboard = hud.querySelector('.dashboard');
  const status = dashboard.querySelector('span');
  const vehicleButton = dashboard.querySelector('button');
  vehicleButton.onclick = toggleCar;
  hud.querySelector('[data-action=cam]').onclick = () => action('KeyC');
  const pedals = new Map();
  for (const button of hud.querySelectorAll('[data-pedal]')) {
    const key = button.dataset.pedal;
    button.onpointerdown = e => {
      button.setPointerCapture(e.pointerId);
      pedals.set(key, e.pointerId);
      button.setAttribute('aria-pressed', 'true');
    };
    button.onlostpointercapture = e => {
      if (pedals.get(key) === e.pointerId) {
        pedals.delete(key);
        button.setAttribute('aria-pressed', 'false');
      }
    };
  }
  const stick = hud.querySelector('.stick');
  const use = hud.querySelector('[data-action=use]');
  const run = hud.querySelector('[data-action=run]');
  const duck = hud.querySelector('[data-action=duck]');
  const sensitivity = hud.querySelector('input');
  hud.querySelector('[type=checkbox]').onchange = e => hud.classList.toggle('lefty', e.target.checked);
  let pointer = null, x = 0, forward = 0, jump = false, switchView = false;
  function center() {
    pointer = null;
    x = forward = 0;
    stick.firstElementChild.style.transform = '';
  }
  function move(e) {
    if (e.pointerId !== pointer) return;
    const rect = stick.getBoundingClientRect();
    const dx = e.clientX - rect.left - rect.width / 2;
    const dy = e.clientY - rect.top - rect.height / 2;
    const radius = rect.width * 0.31;
    const length = Math.max(radius, Math.hypot(dx, dy));
    x = dx / length;
    forward = -dy / length;
    stick.firstElementChild.style.transform = 'translate(' + x * radius + 'px,' + -forward * radius + 'px)';
  }
  stick.onpointerdown = e => {
    if (pointer !== null) return;
    pointer = e.pointerId;
    stick.setPointerCapture(pointer);
    move(e);
  };
  stick.onpointermove = move;
  stick.onlostpointercapture = e => { if (pointer === e.pointerId) center(); };
  function toggle(button) {
    button.setAttribute('aria-pressed', String(button.getAttribute('aria-pressed') !== 'true'));
  }
  function action(code) {
    if (code === 'KeyF') toggleCar();
    if (code === 'Space') jump = true;
    if (code === 'KeyC') switchView = true;
    if (code === 'KeyQ') toggle(duck);
  }
  run.onclick = () => toggle(run);
  duck.onclick = () => toggle(duck);
  use.onclick = interact;
  hud.querySelector('[data-action=view]').onclick = () => action('KeyC');
  hud.querySelector('[data-action=jump]').onclick = () => action('Space');
  function reset() {
    center();
    pedals.clear();
    for (const button of hud.querySelectorAll('[data-pedal]')) button.removeAttribute('aria-pressed');
    jump = switchView = false;
    for (const button of [run, duck]) button.setAttribute('aria-pressed', 'false');
  }
  reset();
  return {
    action, reset,
    get sensitivity() { return sensitivity.valueAsNumber; },
    active(visible, canUse) {
      if (!visible && !hud.hidden) reset();
      hud.hidden = !visible;
      use.hidden = !canUse;
    },
    vehicle(car, nearby, message) {
      hud.classList.toggle('driving', Boolean(car));
      dashboard.hidden = !car && !nearby;
      if (dashboard.hidden) return;
      const label = car ? 'Exit' : 'Enter';
      const speed = car && (car.speed < -0.03 ? 'R' : car.speed > 0.03 ? 'D' : 'N');
      const text = car ? message || (car.name + ' · ' + speed + '  ' + car.kmh + ' km/h · ' + Math.ceil(car.condition.fuel) + '%') : nearby.name;
      if (text !== status.textContent) status.textContent = text;
      if (label !== vehicleButton.textContent) vehicleButton.textContent = label;
    },
    read() {
      const held = (a, b) => Number(keys.has(a) || keys.has(b));
      const state = {
        x: x + held('KeyD', 'ArrowRight') - held('KeyA', 'ArrowLeft'),
        forward: forward + held('KeyW', 'ArrowUp') - held('KeyS', 'ArrowDown'),
        run: held('ShiftLeft', 'ShiftRight') || run.getAttribute('aria-pressed') === 'true',
        crouch: duck.getAttribute('aria-pressed') === 'true', jump, switchView
      };
      if (hud.classList.contains('driving')) {
        state.x = Math.max(-1, Math.min(1, state.x));
        state.forward = pedals.has('reverse') ? -1 : pedals.has('gas') ? 1 :
          held('KeyW', 'ArrowUp') - held('KeyS', 'ArrowDown');
        state.handbrake = keys.has('Space') || pedals.has('hold');
      }
      jump = switchView = false;
      return state;
    },
    dispose: () => hud.remove()
  };
}

// Separate from the ground controls so the journal also works in sky view.
export function createJournal(mission, steps, command, echo) {
  const panel = document.createElement('section');
  panel.id = 'journal';
  panel.innerHTML = `
    <button class="story-tab" aria-expanded="false"><b>◇</b><span></span><strong></strong></button>
    <div class="story-body" hidden>
      <small></small><h2></h2><p></p><ol></ol><footer></footer>
    </div>`;
  const blackout = document.createElement('div');
  blackout.id = 'echo-outage';
  blackout.hidden = true;
  blackout.setAttribute('role', 'status');
  blackout.innerHTML = '<small>02:17 AM &nbsp; / &nbsp; ECHO</small><b>◈</b><strong></strong><span></span>';
  document.body.append(panel, blackout);
  const tab = panel.querySelector('.story-tab');
  const label = tab.querySelector('span'), distance = tab.querySelector('strong');
  const body = panel.querySelector('.story-body');
  const actions = body.querySelector('footer');
  const list = body.querySelector('ol');
  function open(value) {
    body.hidden = !value;
    tab.setAttribute('aria-expanded', String(value));
  }
  function button(id, title) {
    const node = document.createElement('button');
    node.textContent = title;
    node.dataset.story = id;
    node.onclick = () => command(id);
    actions.append(node);
  }
  function render(expand = false) {
    const objective = mission.objective;
    const phone = mission.earned && !objective && !mission.saved;
    label.textContent = objective ? (mission.index + 1) + '/' + steps.length + ' · ' + objective.title :
      phone ? (echo.conclusion ? 'Phone · Archive' : 'ECHO · ' + echo.chapter.title) : mission.saved ? 'Resume story' : 'Start story';
    distance.textContent = '';
    body.querySelector('small').textContent = phone ? 'MISSION COMPLETE  /  01' :
      mission.persistent ? 'STORY  /  01     ·     Local checkpoints' : 'STORY  /  01     ·     Session only';
    body.querySelector('h2').textContent = 'Welcome to Nexora';
    body.querySelector('p').textContent = objective?.hint || (phone ?
      'Unknown · “You saw it too. Meet me on the rooftop before sunset.”' :
      'Nia is waiting at arrivals. Meet her, pick up your car and find out why the city goes dark at 2:17.');
    list.replaceChildren();
    if (phone || (mission.saved && objective?.id !== 'keys')) {
      const items = phone ? ['Studio 217 · Key received', 'Phone · Online', 'Ember · Vehicle access'] :
        steps.map((step, i) => (i < mission.index ? '✓ ' : i === mission.index ? '◆ ' : '· ') + step.title);
      items.forEach((item, i) => {
        const li = document.createElement('li');
        li.textContent = item;
        if (!phone && i === mission.index) li.setAttribute('aria-current', 'step');
        list.append(li);
      });
    }
    actions.replaceChildren();
    if (objective) {
      if (objective.id === 'keys') button('talk', 'Take keys');
      button('resume', 'Retry checkpoint');
      button('pause', 'Free roam');
    } else if (phone) {
      const chapter = echo.chapter;
      body.querySelector('small').textContent = 'ECHO / 0' + (chapter.step + 1) + (echo.persistent ? '' : ' · Session only');
      body.querySelector('h2').textContent = echo.conclusion ? 'Transmission ended' : chapter.title;
      body.querySelector('p').textContent = echo.conclusion || chapter.line;
      list.replaceChildren();
      if (!echo.conclusion) {
        if (chapter.dest) button(chapter.dest, 'Travel · ' + chapter.dest);
        button('release', chapter.action);
        if (chapter.final) {
          button('keep','Keep archive');
          if(echo.evidence) button('consent','Broadcast waivers');
          else body.querySelector('p').textContent+=' A third option may be hidden beneath the tunnel.';
        }
      }
      button('listen','Read aloud');
      if (chapter.dest !== 'home') button('home', 'Go home');
      button('recall', 'Recall Ember');
      button('restart', 'Replay');
    } else {
      button('resume', mission.saved ? 'Resume checkpoint' : 'Start mission');
      if (mission.saved) button('restart', 'Restart');
    }
    open(expand);
    body.scrollTop = 0;
  }
  tab.onclick = () => open(body.hidden);
  render();
  return {
    render, open,
    tell(text) { body.querySelector('p').textContent = text; open(true); },
    track(point, target, yaw, prompt) {
      let text = prompt;
      if (!text && target) {
        const dx = target.x - point.x, dz = target.z - point.z;
        const angle = Math.atan2(dx, -dz) + yaw;
        const arrow = ['↑','↗','→','↘','↓','↙','←','↖'][(Math.round(angle * 4 / Math.PI) % 8 + 8) % 8];
        text = arrow + ' ' + Math.round(Math.hypot(dx, dz) / 0.32) + ' m';
      }
      if (distance.textContent !== text) distance.textContent = text;
    },
    outage(elapsed) {
      blackout.hidden = elapsed >= 7;
      if (blackout.hidden) return;
      blackout.querySelector('strong').textContent = elapsed < 4 ? 'SIGNAL LOST' : 'N E X O R A';
      blackout.querySelector('span').textContent = elapsed < 4 ?
        'Offshore transmission · 00:0' + Math.ceil(7 - elapsed) : 'Only you remember.';
    },
    dispose() { panel.remove(); blackout.remove(); }
  };
}

// The same directory, history and conversation controls serve mouse, touch
// and keyboard. Only rebuild the content when the player changes views.
export function createCitizenPanel({ citizens, profiles, social, clockText, visit, speak, endTalk }) {
  const toggle = document.getElementById('ai-world-btn');
  const panel = document.getElementById('ai-world-panel');
  const title = document.getElementById('people-title');
  const clock = document.getElementById('people-time');
  const content = document.getElementById('people-content');
  const activities = new Map();
  let partner = null;
  let lastMinute = -1;

  function element(tag, text, parent = content) {
    const node = document.createElement(tag);
    node.textContent = text;
    parent.append(node);
    return node;
  }
  function button(text, action, parent) {
    const node = element('button', text, parent);
    node.type = 'button';
    node.onclick = action;
  }
  function reset(name) {
    title.textContent = name;
    activities.clear();
    content.replaceChildren();
    panel.scrollTop = 0;
  }
  function visible(value) {
    toggle.classList.toggle('active', value);
    toggle.setAttribute('aria-expanded', String(value));
    panel.classList.toggle('visible', value);
  }
  function close() {
    if (partner) endTalk();
    partner = null;
    visible(false);
  }
  function status(c) {
    return (c.state === 'WALKING' ? 'Walking · ' : '') + c.currentActivity;
  }
  function directory() {
    close();
    reset('Citizens');
    visible(true);
    element('small', social.persistent ? 'Local routines · AI paused' : 'Session only · AI paused');
    for (const c of citizens) {
      const profile = profiles[c.name];
      const memory = social.relationship(c.name);
      const row = element('article', '');
      const name = element('strong', c.name, row);
      name.style.borderColor = c.shirtColor;
      element('small', ' · ' + memory.bond + ' · ' + profile.district, row);
      activities.set(c, element('p', status(c), row));
      if (memory.favor === 'carrying') element('em', profile.item + ' → ' + profile.to, row);
      if (memory.favor === 'delivered') element('em', 'Report back to ' + c.name, row);
      const actions = element('footer', '', row);
      button('Visit & talk', () => { close(); visit(c); }, actions);
      button('Profile', () => history(c), actions);
    }
  }
  function history(c) {
    const profile = profiles[c.name];
    const memory = social.relationship(c.name);
    reset(c.name + ' · ' + profile.role);
    element('small', memory.bond + ' · Trust ' + memory.trust + '/4 · Visits ' + memory.visits);
    element('h3', 'Shared memories');
    if (!memory.memories.length) element('p', 'You haven’t met yet.');
    for (const entry of memory.memories) element('p', entry);
    element('h3', profile.district);
    for (const [hour, activity] of profile.day) element('p', clockText(hour) + '  ·  ' + activity);
    const actions = element('footer', '');
    button('Visit & talk', () => { close(); visit(c); }, actions);
    button('All citizens', directory, actions);
  }
  function talk(c, action = 'hello') {
    const { line, choices } = speak(c, action);
    const memory = social.relationship(c.name);
    partner = c;
    visible(true);
    reset(c.name + ' · ' + profiles[c.name].role);
    element('small', memory.bond + ' · Trust ' + memory.trust + '/4');
    const quote = element('blockquote', line);
    quote.setAttribute('aria-live', 'polite');
    const replies = element('section', '');
    for (const choice of choices) button(choice.title, () => talk(c, choice.id), replies);
    const actions = element('footer', '');
    button('Goodbye', close, actions);
    button('All citizens', directory, actions);
  }
  toggle.onclick = () => panel.classList.contains('visible') ? close() : directory();
  const dismiss = document.getElementById('people-close');
  dismiss.onclick = close;
  return {
    talk, close,
    get open() { return panel.classList.contains('visible'); },
    get talking() { return Boolean(partner); },
    update(hour) {
      if (!this.open || lastMinute === Math.floor(hour * 60)) return;
      lastMinute = Math.floor(hour * 60);
      clock.textContent = clockText(hour);
      for (const [citizen, label] of activities) {
        const next = status(citizen);
        if (label.textContent !== next) label.textContent = next;
      }
    },
    dispose() { close(); toggle.onclick = dismiss.onclick = null; content.replaceChildren(); }
  };
}

export function createWallet(bank, cargo, command, saves, map, roomMenu) {
  const tab = document.createElement('button');
  tab.id = 'wallet-tab';
  const story = document.querySelector('.story-tab');
  const row = document.createElement('div');
  row.className = 'phone-row';
  story.before(row);
  row.append(story, tab);
  const dialog = document.createElement('dialog');
  dialog.id = 'wallet';
  dialog.setAttribute('aria-label', 'Nexora wallet');
  dialog.innerHTML = `<header><strong></strong><button aria-label="Close wallet">×</button></header>
    <p></p><nav></nav><section></section><small></small>`;
  document.body.append(dialog);
  const close = () => dialog.close();
  dialog.querySelector('button').onclick = close;
  const s = bank.state, body = dialog.querySelector('section');
  let page = 'Bank', last = '', drinkSeconds;
  function button(parent, text, action, disabled = false) {
    const b = document.createElement('button');
    b.textContent = text;
    b.disabled = disabled;
    b.onclick = action;
    parent.append(b);
    return b;
  }
  function line(title, text) {
    const h = document.createElement('h3'), p = document.createElement('p');
    h.textContent = title;
    p.textContent = text;
    body.append(h, p);
  }
  function purchase(id, title) {
    button(body, title + ' · ' + bank.prices[id] + ' Cr', () => {
      if (bank.buy(id)) command('purchase');
      render();
    }, s.credits < bank.prices[id] || (id === 'coffee' && s.coffee >= 9));
  }
  function render() {
    drinkSeconds = undefined;
    const nav = dialog.querySelector('nav');
    nav.replaceChildren();
    for (const name of ['Bank', 'Inventory', 'Property', 'Map', 'Garage', 'Gallery', 'Settings', 'Saves', 'Room']) {
      button(nav, name, () => { page = name; render(); dialog.scrollTop = 0; }).setAttribute('aria-pressed', String(page === name));
    }
    dialog.querySelector('strong').textContent = s.credits + ' Cr · ' + bank.rank;
    dialog.querySelector('p').textContent = s.meters + ' m driven  /  ' + s.favors.size + ' favors completed';
    body.replaceChildren();
    if (page === 'Room') roomMenu(body,button,line);
    else if (page === 'Map') map(body, button, line, close);
    else if (page === 'Saves') saves(body, button, line);
    else if (page === 'Gallery') {
      line('Camera','Keep four recent photos on this device per slot. Select a photo to download it. Photos are separate from save exports.');
      button(body,'Take photo',()=>{ close(); command('capture'); });
      command('photos').forEach((url,i)=>{
        const link=document.createElement('a'), image=document.createElement('img');
        image.src=url;
        image.alt='Download photo '+(i+1);
        image.style.cssText='width:100%;border-radius:10px;margin-top:8px';
        link.href=url;
        link.download='Nexora-'+(i+1)+'.jpg';
        link.append(image);
        body.append(link);
      });
    }
    else if (page === 'Garage') {
      for(const [name,car] of Object.entries(s.fleet)){
        line(name, 'Fuel '+Math.ceil(car.fuel)+'% · Condition '+Math.floor(car.health)+'%');
        button(body,'Refuel · 15 Cr',()=>{bank.service(name,'fuel');render();},car.fuel>=100||s.credits<15);
        button(body,'Repair · 35 Cr',()=>{bank.service(name,'health');render();},car.health>=100||s.credits<35);
      }
      line('Roadside service','An empty tank limits engine power. Driving still earns credits.');
    } else if (page === 'Settings') {
      line('Dialogue','Use an installed English voice for ECHO. Text stays on screen when no local voice is available.');
      button(body,s.narration?'Disable narration':'Enable narration',()=>{
        s.narration=!s.narration;bank.save();render();
      });
      line('Power','Battery saver limits rendering to about 30 frames per second on a 60 Hz display.');
      button(body,s.saver?'Disable battery saver':'Enable battery saver',()=>{s.saver=!s.saver;bank.save();render();});
      line('Standard gamepad','Left stick moves or steers. Right stick looks. A jumps, B interacts, X enters or exits, Y changes view. Hold LB to run. Triggers drive and reverse.');
    } else if (page === 'Bank') {
      line('Road allowance', (s.cafe ? 50 : 30) + ' Cr every 100 m driven. Next payout in ' + (100 - s.meters % 100) + ' m.');
      line('Community rewards', 'Earn 75 Cr per completed favor and 250 Cr for your first story completion.');
      line('Reputation', 'Complete two favors for Trusted Citizen or drive 300 m for Professional Driver. Own a café share and finish three favors for City Influencer.');
      button(body, s.muted ? 'Sound off · Enable' : 'Sound on · Mute', () => { bank.toggleSound(); command('sound'); render(); });
    } else if (page === 'Inventory') {
      line('Café coffee · ' + s.coffee + '/9', 'Drink for 60 seconds of faster sprinting.');
      purchase('coffee', 'Buy coffee');
      button(body, 'Drink', () => { if (bank.drink()) command('purchase'); render(); }, !s.coffee);
      line('Deliveries', cargo().join(' · ') || 'No parcels. Ask a citizen about their work.');
      line('Keys', [s.studio && 'Studio 217 · Ember', s.parking && 'Boulevard parking'].filter(Boolean).join(' · ') || 'No keys yet.');
    } else {
      line('Studio 217', s.studio ? 'Owned' : 'Complete Welcome to Nexora to receive the key.');
      if (s.studio) button(body, 'Go home', () => { close(); command('home'); });
      line('Boulevard parking', s.parking ? 'Owned · Recall Ember here during free roam.' : 'Reserve a parking space by Studio 217 with Ember recall.');
      if (!s.parking) purchase('parking', 'Buy space');
      else {
        button(body, 'Visit space', () => { close(); command('parking'); });
        button(body, 'Recall Ember', () => { close(); command('recall'); }, !command('canRecall'));
      }
      line('Village café', s.cafe ? 'Share owned · Road bonus active' : 'Sponsor deliveries and earn 20 extra credits per 100 m driven.');
      if (!s.cafe) purchase('cafe', 'Buy share');
    }
    dialog.querySelector('small').textContent = bank.persistent ? 'Autosaved on this device' : 'Session only · Storage unavailable';
    update();
  }
  function update() {
    const seconds = Math.ceil((s.boostUntil - Date.now()) / 1000);
    const text = s.credits + ' Cr' + (seconds > 0 ? ' · ' + seconds + 's' : '');
    if (last !== text) { tab.textContent = text; last = text; }
    if (dialog.open && page === 'Inventory' && drinkSeconds !== seconds) {
      drinkSeconds = seconds;
      const drink = body.querySelectorAll('button')[1];
      drink.disabled = !s.coffee || seconds > 0;
      drink.textContent = seconds > 0 ? 'Active · ' + seconds + 's' : 'Drink';
    }
  }
  tab.setAttribute('aria-label', 'Open wallet');
  tab.onclick = () => {
    if (!command('open')) return;
    dialog.showModal();
    dialog.scrollTop = 0;
    render();
  };
  update();
  return { update, get open() { return dialog.open; }, dispose() { dialog.remove(); } };
}

// Start the Web Audio graph only in response to a user gesture.
export function createEffects(settings) {
  let context, engine, volume, master, stride = 0, flashing = false;
  let speaking=false;
  function stopSpeech(){
    if(speaking) window.speechSynthesis?.cancel();
    speaking=false;
  }
  function sync() {
    if(settings.muted || document.hidden) stopSpeech();
    if (master) master.gain.setTargetAtTime(settings.muted || document.hidden ? 0 : 0.5, context.currentTime, 0.015);
  }
  function unlock() {
    if (settings.muted || !window.AudioContext) return;
    if (!context) {
      context = new AudioContext();
      master = context.createGain();
      master.connect(context.destination);
      volume = context.createGain();
      volume.gain.value = 0;
      volume.connect(master);
      engine = context.createOscillator();
      engine.type = 'triangle';
      engine.connect(volume);
      engine.start();
      sync();
    }
    if (context.state === 'suspended' || context.state === 'interrupted') context.resume().catch(() => {});
  }
  function effect(start, end, duration, level) {
    if (!context || settings.muted || document.hidden) return;
    const source = context.createOscillator(), gain = context.createGain(), t = context.currentTime;
    source.type = 'triangle';
    source.frequency.setValueAtTime(start, t);
    source.frequency.exponentialRampToValueAtTime(end, t + duration);
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(level, t + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    source.connect(gain).connect(master);
    source.start(t);
    source.stop(t + duration);
  }
  function click(event) {
    unlock();
    if (event.target.closest?.('button')) effect(610, 310, 0.065, 0.08);
  }
  window.addEventListener('click', click, true);
  window.addEventListener('keydown', unlock);
  document.addEventListener('visibilitychange', sync);
  return {
    stopSpeech,
    narrate(line){
      const speech=window.speechSynthesis;
      if(!speech || settings.muted || document.hidden) return false;
      const voice=speech.getVoices().find(v=>v.localService && v.lang.startsWith('en'));
      if(!voice) return false;
      stopSpeech();
      const utterance=new SpeechSynthesisUtterance(line);
      utterance.voice=voice;
      utterance.onend=utterance.onerror=()=>{speaking=false;};
      speaking=true;
      speech.speak(utterance);
      return true;
    },
    thunder(active) {
      if (active && !flashing) effect(88,26,1.62,.19);
      flashing = active;
    },
    toggle() { unlock(); sync(); },
    reward() { effect(480, 1280, 0.32, 0.17); },
    step(distance) {
      stride += distance;
      if (stride >= 0.47) { stride %= 0.47; effect(135, 38, 0.12, 0.22); }
    },
    motor(car) {
      if (!context) return;
      const t = context.currentTime;
      engine.frequency.setTargetAtTime(47 + Math.abs(car?.speed || 0) * 17, t, 0.08);
      volume.gain.setTargetAtTime(car ? 0.095 : 0, t, 0.04);
    },
    dispose() {
      window.removeEventListener('click', click, true);
      window.removeEventListener('keydown', unlock);
      document.removeEventListener('visibilitychange', sync);
      stopSpeech();
      context?.close();
    }
  };
}

// North is negative Z. Keep cartography independent of the WebGL render loop.
export function showMap(body, button, line, point, cars, goal, waypoint, select, travel, relay) {
  const canvas=document.createElement('canvas');
  canvas.width=660;
  canvas.height=792;
  canvas.style.cssText='width:100%;border-radius:12px;cursor:crosshair';
  canvas.setAttribute('aria-label','Island map. Tap land to set a destination.');
  const ctx=canvas.getContext('2d');
  const px=x=>(x+70)*6, py=z=>(z+53)*6;
  function dot(x,z,r,color) {
    ctx.fillStyle=color;
    ctx.beginPath();
    ctx.arc(px(x),py(z),r,0,Math.PI*2);
    ctx.fill();
  }
  function draw(target) {
    ctx.fillStyle='#08243a';
    ctx.fillRect(0,0,660,792);
    ctx.fillStyle='#37665c';
    ctx.fillRect(px(-20),py(34),240,240);
    ctx.fillRect(px(27),py(41),60,108);
    ctx.fillStyle='#77938b';
    for(const z of [42,50,58,66]) ctx.fillRect(px(-5),py(z)-4,z===50?237:138,8);
    for(const x of [2,10]) ctx.fillRect(px(x)-4,py(35),8,222);
    dot(-12,54,25,'#219ca6');
    dot(-3,-14,198,'#245652');
    dot(-54,0,66,'#455568');
    ctx.fillStyle='#bed9dd';
    ctx.font='600 21px system-ui';
    ctx.fillText('MERIDIAN',353,500);
    ctx.fillText('AIRPORT',540,573);
    ctx.fillText('WEST QUAY',29,408);
    ctx.fillText('NEXORA',332,102);
    ctx.fillText('N ↑',24,40);
    dot(13.5,-19.48,9,'#c89dfa');
    cars.forEach(car=>dot(car.pos.x,car.pos.z,6,'#75d9ff'));
    if(goal) dot(goal.x,goal.z,10,'#ffca65');
    if(target) dot(target.x,target.z,8,'#ff7676');
    if(point) dot(point.x,point.z,6,'white');
  }
  draw(waypoint);
  body.append(canvas);
  line('Island guide','White · You   /   Blue · Cars   /   Violet · Studio   /   Gold · Mission. Tap to place a red waypoint. The journal shows straight-line directions during free roam.');
  const status=document.createElement('p');
  body.append(status);
  function mark(target) {
    select(target);
    draw(target);
    status.textContent=target && point ? Math.round(Math.hypot(point.x-target.x,point.z-target.z)/.32)+' m away' : target ? 'Waypoint set' : '';
  }
  canvas.onclick=event=>{
    const rect=canvas.getBoundingClientRect();
    mark({x:(event.clientX-rect.left)*110/rect.width-70,z:(event.clientY-rect.top)*132/rect.height-53});
  };
  if (relay) {
    if (relay.active) button(body,'Cancel job',()=>relay.toggle());
    else {
      line('Jobs','Time starts at the first marker. Follow the gold rings. Collect four survey chips for a hidden job.');
      button(body,'Quay relay · 45 s · 60 Cr',()=>relay.toggle('courier'));
      button(body,'Runway sprint · 35 s · 110 Cr',()=>relay.toggle('race'));
      button(body,'Glasswater rescue · 58 s · 95 Cr',()=>relay.toggle('rescue'));
      if(relay.dispatch) button(body,'Blackout dispatch · 52 s · 85 Cr',()=>relay.toggle('outage'));
      if (relay.secret) button(body,'Surveyors’ cache · 70 s · 150 Cr',()=>relay.toggle('archive'));
      line('Field notes','Drive Citrine across the bridge for the sprint. For the rescue, dive to the gold ring and bring the swimmer back to shore.');
    }
  }
  button(body,'Clear pin',()=>mark(null));
  for(const [id,label] of [['meridian','Meridian'],['basin','Glasswater'],['runway','Airport'],['circuit','GT Race'],['quay','West Quay'],['hero','Civic'],['coast','Beach'],['ember','Ember']])
    button(body,label,()=>travel(id));
}
