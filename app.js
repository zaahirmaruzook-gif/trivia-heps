// All user text is added with textContent, never innerHTML, so names and questions cannot inject code.
const configured = Boolean(SUPABASE_URL && SUPABASE_KEY && window.supabase);
const db = configured ? window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY) : null;
const FREE = ['🎅','🤶','🧝','⛄','🎄','🐨'];
let user = null, profile = null, avatars = [], owned = [], tester = false, timer = null, screenNo = 0;

const app = document.getElementById('app');

// ---------- sound (made by the browser, so there are no audio files to upload) ----------
let audio = null;
// Browsers only allow sound after the player has clicked or pressed something.
function unlockAudio() {
  const Context = window.AudioContext || window.webkitAudioContext;
  if (!Context) return;
  audio = audio || new Context();
  if (audio.state === 'suspended') audio.resume();
}
addEventListener('pointerdown', unlockAudio);
addEventListener('keydown', unlockAudio);
function tone(freq, delay, length, type, volume) {
  if (!audio) return;
  const osc = audio.createOscillator(), gain = audio.createGain(), start = audio.currentTime + delay;
  osc.type = type; osc.frequency.value = freq;
  gain.gain.setValueAtTime(volume, start);
  gain.gain.exponentialRampToValueAtTime(0.001, start + length);
  osc.connect(gain).connect(audio.destination);
  osc.start(start); osc.stop(start + length);
}
function answerSound(correct) {
  if (correct) [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.09, 0.25, 'triangle', 0.2));
  else [220, 165].forEach((f, i) => tone(f, i * 0.18, 0.3, 'sawtooth', 0.12));
}
function h(tag, props, ...kids) {
  const el = Object.assign(document.createElement(tag), props || {});
  el.append(...kids.flat().filter(k => k !== null && k !== undefined && k !== false));
  return el;
}
const btn = (text, onclick, cls) => h('button', { type: 'button', textContent: text, onclick, className: cls || '' });
const say = text => h('p', { textContent: text });
// Every new screen stops the previous screen's timers and polling.
function screen(...kids) { screenNo++; clearTimeout(timer); app.replaceChildren(...kids.flat().filter(Boolean)); scrollTo(0, 0); }
async function must(request) { const { data, error } = await request; if (error) throw error; return data; }
const rpc = (name, args) => must(db.rpc(name, args));
async function attempt(fn) { try { await fn(); } catch (e) { alert(e.message || 'Something went wrong'); } }
const stored = {
  get: k => { try { return sessionStorage.getItem(k); } catch (e) { return null; } },
  set: (k, v) => { try { sessionStorage.setItem(k, v); } catch (e) {} }
};

function needsSetup() {
  screen(h('h2', { textContent: 'Online play is not set up yet' }),
    say('Add your Supabase URL and publishable key to config.js (see README). Solo play works without it.'), btn('Back', home));
}
const online = fn => () => configured ? fn() : needsSetup();

async function refreshUser() {
  if (!db) return nav();
  try {
    const { data } = await db.auth.getSession();
    user = data.session ? data.session.user : null;
    avatars = await must(db.from('avatars').select('*').order('price'));
    profile = user ? await must(db.from('profiles').select('*').eq('id', user.id).single()) : null;
    owned = user ? (await must(db.from('owned_avatars').select('emoji'))).map(r => r.emoji) : [];
    // The database decides who is a tester. Without tester.sql this simply stays false.
    tester = user ? (await db.rpc('is_tester')).data === true : false;
  } catch (e) { console.error(e); }
  nav();
}
function nav() {
  document.getElementById('nav').replaceChildren(...(user && profile ? [
    h('span', { textContent: `${profile.avatar} ${profile.username} · 🪙 ${profile.tokens}` }),
    btn('My question sets', mySets), btn('Avatar shop', shop),
    btn('Sign out', () => attempt(async () => { await db.auth.signOut(); await refreshUser(); home(); }))
  ] : [btn('Sign in / Create account', online(() => authScreen(false)))]));
}

function home() {
  history.replaceState(null, '', location.pathname);
  screen(h('div', { className: 'big-emoji', textContent: '🎅 🏖️ 🎄' }),
    h('h1', { textContent: 'Christmas Trivia!' }),
    h('div', { className: 'center' },
      say('Australian and Victorian Christmas quizzes. Play solo, or host a live game for friends.'),
      h('div', { className: 'row' }, btn('Join or watch a game', online(() => joinScreen()), 'primary'),
        btn('Host a game', online(hostScreen), 'primary'), btn('Play solo', soloPick)),
      say('Guests can join and watch. Sign in to host, make question sets and earn tokens.')));
}

// ---------- accounts ----------
function authScreen(creating) {
  const name = h('input', { placeholder: 'Nickname (not your full name)', maxLength: 16, required: true, autocomplete: 'nickname' });
  const email = h('input', { type: 'email', placeholder: 'Email', required: true, autocomplete: 'username' });
  const pass = h('input', { type: 'password', placeholder: 'Password', required: true, autocomplete: creating ? 'new-password' : 'current-password' });
  if (creating) pass.minLength = 8;
  const msg = h('p', { className: 'error' });
  const go = h('button', { className: 'primary', textContent: creating ? 'Create account' : 'Sign in' });
  const back = location.origin + location.pathname;
  const form = h('form', { onsubmit: async e => {
    e.preventDefault(); go.disabled = true; msg.textContent = '';
    try {
      const data = await must(creating
        ? db.auth.signUp({ email: email.value.trim(), password: pass.value, options: { data: { username: name.value.trim() }, emailRedirectTo: back } })
        : db.auth.signInWithPassword({ email: email.value.trim(), password: pass.value }));
      if (!data.session) msg.textContent = 'Check your email to confirm your account, then sign in.';
      else { await refreshUser(); home(); }
    } catch (error) { msg.textContent = error.message; }
    go.disabled = false;
  } }, creating ? name : null, email, pass, msg, go);
  screen(h('h2', { textContent: creating ? 'Create account' : 'Sign in' }), form,
    h('div', { className: 'row' },
      btn(creating ? 'I already have an account' : 'Create an account', () => authScreen(!creating)),
      creating ? null : btn('Forgot password', () => attempt(async () => {
        if (!email.value) throw new Error('Type your email first');
        await must(db.auth.resetPasswordForEmail(email.value.trim(), { redirectTo: back }));
        msg.textContent = 'If that account exists, a reset email is on its way.';
      })), btn('Back', home)));
}
function newPassword() {
  const pass = h('input', { type: 'password', placeholder: 'New password', minLength: 8, required: true, autocomplete: 'new-password' });
  screen(h('h2', { textContent: 'Choose a new password' }), h('form', { onsubmit: e => {
    e.preventDefault();
    attempt(async () => { await must(db.auth.updateUser({ password: pass.value })); await refreshUser(); home(); });
  } }, pass, h('button', { className: 'primary', textContent: 'Save password' })));
}

// ---------- solo ----------
function soloPick() {
  screen(h('h2', { textContent: 'Pick a difficulty' }), say('Solo games are for practice and do not earn tokens.'),
    h('div', { className: 'row' }, Object.values(BUILT_IN).map(set => btn(set.title, () => solo(set, 0, 0)))), btn('Back', home));
}
function solo(set, i, score) {
  if (i >= set.questions.length) {
    return screen(h('h2', { textContent: 'Finished! 🎉' }), say(`You got ${score} out of ${set.questions.length}.`),
      h('div', { className: 'row' }, btn('Play again', () => solo(set, 0, 0), 'primary'), btn('Home', home)));
  }
  const q = set.questions[i], result = say('');
  const next = btn('Next', () => solo(set, i + 1, score), 'primary'); next.hidden = true;
  const buttons = q.a.map((text, n) => btn('ABCD'[n] + '.  ' + text, () => {
    buttons.forEach(b => b.disabled = true);
    buttons[q.answer].className = 'right';
    if (n === q.answer) score++; else buttons[n].className = 'wrong';
    answerSound(n === q.answer);
    result.textContent = n === q.answer ? 'Correct! 🎉' : 'Not quite.';
    next.hidden = false;
  }));
  screen(h('div', { className: 'status' }, h('span', { textContent: `Question ${i + 1} of ${set.questions.length}` })),
    h('h2', { textContent: q.q }), h('div', { className: 'grid' }, buttons), result,
    h('div', { className: 'row' }, next, btn('Quit', home)));
}

// ---------- question sets ----------
async function loadSets() { return must(db.from('question_sets').select('*').order('created_at')); }
function mySets() {
  attempt(async () => {
    const sets = await loadSets();
    screen(h('h2', { textContent: 'My question sets' }),
      sets.length ? sets.map(s => h('div', { className: 'card' }, h('strong', { textContent: `${s.title} (${s.questions.length})` }),
        h('div', { className: 'row' }, btn('Host', () => host(s), 'primary'), btn('Edit', () => editSet(s)),
          btn('Delete', () => confirm('Delete this set?') && attempt(async () => { await must(db.from('question_sets').delete().eq('id', s.id)); mySets(); }))))) : say('No sets yet.'),
      h('div', { className: 'row' }, btn('New question set', () => editSet(), 'primary'), btn('Back', home)));
  });
}
function editSet(set) {
  const title = h('input', { placeholder: 'Set title', maxLength: 60, value: set ? set.title : '' });
  const list = h('div'), msg = h('p', { className: 'error' }), cards = [];
  function add(data) {
    if (cards.length >= 50) return;
    const q = h('input', { placeholder: 'Question', maxLength: 200, value: data ? data.q : '' });
    const a = [0, 1, 2, 3].map(n => h('input', { placeholder: 'Choice ' + 'ABCD'[n], maxLength: 80, value: data ? data.a[n] : '' }));
    const right = h('select', {}, [0, 1, 2, 3].map(n => h('option', { value: n, textContent: 'Correct answer: ' + 'ABCD'[n] })));
    right.value = data ? data.answer : 0;
    const item = { q, a, right };
    const card = h('div', { className: 'card' }, q, a, right, btn('Remove question', () => { cards.splice(cards.indexOf(item), 1); card.remove(); }));
    cards.push(item); list.append(card);
  }
  (set ? set.questions : [null]).forEach(add);
  const save = btn('Save set', async () => {
    const questions = cards.map(c => ({ q: c.q.value.trim(), a: c.a.map(x => x.value.trim()), answer: Number(c.right.value) }));
    if (!title.value.trim() || !questions.length || questions.some(x => !x.q || x.a.some(t => !t))) {
      msg.textContent = 'Fill in the title, every question and all four choices.'; return;
    }
    save.disabled = true;
    const row = { title: title.value.trim(), questions };
    try {
      await must(set ? db.from('question_sets').update(row).eq('id', set.id) : db.from('question_sets').insert(row));
      mySets();
    } catch (e) { msg.textContent = e.message; save.disabled = false; }
  }, 'primary');
  screen(h('h2', { textContent: set ? 'Edit set' : 'New question set' }), title, list,
    btn('+ Add question', () => add()), msg, h('div', { className: 'row' }, save, btn('Cancel', mySets)));
}

// ---------- shop ----------
const rarity = price => price === 0 ? 'Free' : price <= 200 ? 'Common' : price <= 600 ? 'Rare' : price <= 2000 ? 'Epic' : 'Legendary';
const COLOURS = { Free: '#6a7a70', Common: '#4f6f5f', Rare: '#1f6fc4', Epic: '#8a3fc0', Legendary: '#b86e00' };
function badge(name) {
  const el = h('div', { textContent: name });
  el.style.cssText = `color:${COLOURS[name]};font-weight:700;font-size:13px;margin-bottom:6px`;
  return el;
}
function openPack(button) {
  button.disabled = true;
  attempt(async () => {
    const won = await rpc('open_pack');
    await refreshUser();
    screen(h('div', { className: 'center' }, h('h2', { textContent: 'Opening your pack…' }), h('div', { className: 'code', textContent: '🎁' })));
    const mine = screenNo;
    timer = setTimeout(() => {
      if (mine !== screenNo) return;
      answerSound(true);
      const face = h('div', { textContent: won.emoji });
      face.style.fontSize = '96px';
      screen(h('div', { className: 'center' }, h('h2', { textContent: 'You got a new avatar!' }), face, badge(won.rarity),
        h('div', { className: 'row' },
          btn('Use it', () => attempt(async () => { await rpc('set_avatar', { p_emoji: won.emoji }); await refreshUser(); shop(); }), 'primary'),
          btn('Back to shop', shop))));
    }, 1200);
  }).finally(() => button.disabled = false);
}
function testerBox() {
  const amount = h('input', { type: 'number', value: 1000, min: -1000000, max: 1000000 });
  return h('div', { className: 'card' }, h('h3', { textContent: '🧪 Tester: add tokens' }), amount,
    btn('Add tokens', () => attempt(async () => {
      await rpc('add_test_tokens', { p_amount: Math.trunc(Number(amount.value)) });
      await refreshUser(); shop();
    })));
}
function shop() {
  const tiles = avatars.map(a => {
    const have = a.price === 0 || owned.includes(a.emoji);
    const locked = !have && profile.games_played < a.min_games;
    const label = profile.avatar === a.emoji ? 'Selected' : have ? 'Use' : locked ? `Play ${a.min_games} games` : `🪙 ${a.price}`;
    const b = btn(label, () => {
      if (!have && !confirm(`Buy ${a.emoji} for ${a.price} tokens?`)) return;
      b.disabled = true;
      attempt(async () => {
        if (!have) await rpc('buy_avatar', { p_emoji: a.emoji });
        await rpc('set_avatar', { p_emoji: a.emoji });
        await refreshUser(); shop();
      });
    });
    b.disabled = profile.avatar === a.emoji || locked || (!have && profile.tokens < a.price);
    return h('div', { className: 'card tile' }, h('div', { className: 'face', textContent: a.emoji }), badge(rarity(a.price)), b);
  });
  const packButton = btn('Open a pack', () => openPack(packButton), 'primary');
  packButton.disabled = profile.tokens < 150 || avatars.every(a => a.price === 0 || owned.includes(a.emoji));
  screen(h('h2', { textContent: 'Avatar shop' }), say(`🪙 ${profile.tokens} tokens · ${profile.games_played} games played`),
    say('Finish live games of 5 or more questions to earn tokens: 10 for playing, plus 5 per correct answer, up to 200 a day.'),
    h('div', { className: 'card center' }, h('h3', { textContent: '🎁 Avatar pack · 🪙 150' }),
      say('One new avatar, never a duplicate. Common 60%, Rare 25%, Epic 12%, Legendary 3%. If you own a whole rarity, its chance is shared among the others.'),
      packButton),
    h('div', { className: 'tiles' }, tiles), btn('Back', home));
  if (tester) app.prepend(testerBox());
}

// ---------- hosting and joining ----------
function hostScreen() {
  if (!user) return authScreen(false);
  attempt(async () => {
    const sets = await loadSets();
    screen(h('h2', { textContent: 'Host a game' }), say('Choose a question set.'),
      h('div', { className: 'row' }, Object.values(BUILT_IN).map(s => btn(s.title, () => host(s), 'primary'))),
      h('h3', { textContent: 'My sets' }), h('div', { className: 'row' }, sets.map(s => btn(s.title, () => host(s)))),
      h('div', { className: 'row' }, btn('Make a new set', () => editSet()), btn('Back', home)));
  });
}
let hosting = false;
function host(set) {
  if (hosting) return;
  hosting = true;
  attempt(async () => watch(await rpc('host_game', { p_title: set.title, p_questions: set.questions }))).finally(() => hosting = false);
}

function joinScreen(prefill) {
  const code = h('input', { placeholder: '6-digit game code', inputMode: 'numeric', maxLength: 6, value: prefill || '' });
  const name = h('input', { placeholder: 'Nickname', maxLength: 16, value: profile ? profile.username : '' });
  const mine = avatars.filter(a => a.price === 0 || owned.includes(a.emoji)).map(a => a.emoji);
  const choices = mine.length ? mine : FREE;
  let face = profile && choices.includes(profile.avatar) ? profile.avatar : choices[0];
  const faces = choices.map(f => btn(f, () => { face = f; faces.forEach(b => b.className = b.textContent === f ? 'picked' : ''); }, f === face ? 'picked' : ''));
  screen(h('h2', { textContent: 'Join or watch a game' }), code, name, say('Choose your avatar'),
    h('div', { className: 'row faces' }, faces),
    h('div', { className: 'row' },
      btn('Join game', () => attempt(async () => {
        const c = code.value.trim();
        if (stored.get('seat:' + c)) return watch(c);
        const joined = await rpc('join_game', { p_code: c, p_name: name.value, p_avatar: face });
        stored.set('seat:' + c, joined.secret);
        watch(c);
      }), 'primary'),
      btn('Just watch', () => watch(code.value.trim())), btn('Back', home)));
}

// One screen for host, players and spectators. It asks the database for the latest state every 1.5 seconds.
function watch(code) {
  screen(say('Loading game…'));
  const mine = screenNo, secret = stored.get('seat:' + code);
  history.replaceState(null, '', '?code=' + encodeURIComponent(code));
  let last = '', busy = false, sounded = -1;
  async function tick() {
    if (mine !== screenNo) return;
    clearTimeout(timer);
    try {
      const g = await rpc('game_state', { p_code: code, p_secret: secret });
      if (mine !== screenNo) return;
      if (!g) { screen(h('h2', { textContent: 'Game not found' }), say('The code is wrong or the host ended the game.'), btn('Home', home)); return; }
      const key = JSON.stringify(g);
      if (key !== last) { last = key; draw(g); }
      // The host's browser reveals the answer when time runs out or everyone has answered.
      if (g.is_host && g.status === 'question' && (g.seconds_left <= 0 || (g.players.length && g.answered >= g.players.length))) await advance(g);
    } catch (e) {
      console.error(e); last = '';
      app.replaceChildren(say('Connection problem. Trying again…'), btn('Home', home));
    }
    if (mine === screenNo) { clearTimeout(timer); timer = setTimeout(tick, 1500); }
  }
  const advance = g => rpc('advance_game', { p_code: code, p_status: g.status, p_index: g.index });
  async function act(fn) {
    if (busy) return;
    busy = true;
    await attempt(fn);
    busy = false; last = ''; tick();
  }
  function draw(g) {
    const me = g.me, playing = g.status === 'question' || g.status === 'reveal';
    if (g.status === 'reveal' && me && sounded !== g.index) { sounded = g.index; answerSound(me.choice === g.answer); }
    const parts = [h('div', { className: 'status' }, h('span', { textContent: `${g.title} · ${code}` }),
      h('span', { textContent: g.is_host ? 'Hosting' : me ? 'Playing' : 'Watching' }))];
    if (g.status === 'lobby') {
      parts.push(say('Join with this code:'), h('div', { className: 'code', textContent: code }),
        h('p', { className: 'center', textContent: location.origin + location.pathname + '?code=' + code }));
    }
    if (playing) {
      parts.push(h('div', { className: 'status' }, h('span', { textContent: `Question ${g.index + 1} of ${g.total}` }),
        h('span', { textContent: g.status === 'question' ? `⏱ ${g.seconds_left}s · ${g.answered}/${g.players.length} answered` : 'Answer' })),
        h('h2', { textContent: g.question.q }));
      parts.push(h('div', { className: 'grid' }, g.question.a.map((text, n) => {
        const chosen = me && me.choice === n;
        const b = btn('ABCD'[n] + '.  ' + text, () => act(() => rpc('submit_answer', { p_code: code, p_secret: secret, p_index: g.index, p_choice: n })),
          g.status === 'reveal' ? (n === g.answer ? 'right' : chosen ? 'wrong' : '') : chosen ? 'chosen' : '');
        b.disabled = !me || g.status !== 'question' || me.choice !== null || g.seconds_left <= 0;
        return b;
      })));
    }
    if (g.status === 'done') {
      parts.push(h('h2', { textContent: 'Final scores 🏆' }));
      if (me && me.earned) parts.push(say(`You earned 🪙 ${me.earned} tokens!`));
      if (user) refreshUser();
    }
    if (g.status !== 'question') {
      parts.push(h('h3', { textContent: `Players (${g.players.length})` }), ...g.players.map((p, i) => h('div', { className: 'score' },
        h('span', { textContent: `${i + 1}. ${p.avatar} ${p.name}${me && me.id === p.id ? ' (you)' : ''}` }),
        h('span', {}, `${p.score} pts `, g.is_host && g.status !== 'done' ? btn('Remove', () => act(() => rpc('kick_player', { p_code: code, p_player: p.id }))) : null))));
    }
    const controls = h('div', { className: 'row' });
    if (g.is_host) {
      if (g.status !== 'done') {
        const label = g.status === 'lobby' ? 'Start game' : g.status === 'question' ? 'Show answer' : g.index < g.total - 1 ? 'Next question' : 'Show final scores';
        const b = btn(label, () => act(() => advance(g)), 'primary');
        b.disabled = !g.players.length;
        controls.append(b);
      }
      controls.append(btn('End game', () => confirm('End this game for everyone?') && attempt(async () => { await rpc('end_game', { p_code: code }); home(); })));
    } else controls.append(btn('Leave', home));
    app.replaceChildren(...parts, controls);
  }
  tick();
}

// ---------- start ----------
(async () => {
  const code = new URLSearchParams(location.search).get('code');
  let recovering = false;
  if (db) db.auth.onAuthStateChange(event => { if (event === 'PASSWORD_RECOVERY') { recovering = true; setTimeout(newPassword, 0); } });
  home();
  await refreshUser();
  if (recovering) return;
  if (code && configured) {
    history.replaceState(null, '', '?code=' + encodeURIComponent(code));
    if (stored.get('seat:' + code)) watch(code); else joinScreen(code);
  }
})();
