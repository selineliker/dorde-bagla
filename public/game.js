/* Dörde Bağla — istemci */
const socket = io({ transports: ['polling', 'websocket'], reconnectionDelay: 500, timeout: 30000 });
const $ = (id) => document.getElementById(id);

const PALETTE = {
  red:    ['#ff5a66', '#f50018', '#a80010'],
  yellow: ['#ffe94d', '#ffc400', '#c78600'],
  green:  ['#4dff88', '#00d647', '#008a2e'],
  blue:   ['#5cc8ff', '#0090ff', '#0058b8'],
  purple: ['#c77dff', '#9b1fff', '#6200b0'],
  pink:   ['#ff7ad1', '#ff0f9b', '#b3006b'],
  orange: ['#ffa24d', '#ff6a00', '#b84a00'],
};
const AVATARS = ['😀', '😎', '🦊', '🐱', '🐼', '🦁', '🐸', '🦄', '👑', '🔥'];
const EMOJIS = ['😂', '😍', '😎', '😢', '😡', '👏', '👍', '🔥', '🎉', '🤔'];

// ── Kalıcı ayarlar (telefonda saklanır) ────
function load(key, defaults) {
  try { return { ...defaults, ...JSON.parse(localStorage.getItem(key)) }; } catch { return { ...defaults }; }
}
function store(key, value, box = localStorage) {
  try { box.setItem(key, JSON.stringify(value)); } catch { /* gizli sekme */ }
}
let settings = load('dbSettings', { name: '', avatar: '😀', mine: 'red', rival: 'yellow',
  sounds: { win: true, loss: true, draw: true, join: true } });
let stats = load('dbStats', { win: 0, loss: 0, draw: 0 });
let session = null;
try { session = JSON.parse(sessionStorage.getItem('dordeBaglaRoom')); } catch { /* yok */ }

// ── Sesler (dosyasız, telefonda üretilir) ──
let audio;
document.addEventListener('pointerdown', () => {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return;
  audio = audio || new Ctx();
  if (audio.state !== 'running') audio.resume();
});
const TUNES = { win: [523, 659, 784, 1047], loss: [392, 330, 262, 196], draw: [440, 440, 440], join: [660, 880] };
function play(kind) {
  if (!settings.sounds[kind] || !audio) return;
  TUNES[kind].forEach((freq, i) => {
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    const t = audio.currentTime + i * 0.15;
    osc.type = 'triangle';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.2, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
    osc.connect(gain).connect(audio.destination);
    osc.start(t);
    osc.stop(t + 0.25);
  });
}

// ── Ekranlar, uyarılar ─────────────────────
function showScreen(name) {
  document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('active', s.id === `${name}-screen`));
}
let toastTimer;
function toast(text) {
  $('toast').textContent = text;
  $('toast').classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('toast').classList.add('hidden'), 3000);
}
function modal(title, text, okLabel, onOk, cancel = true) {
  $('modal-title').textContent = title;
  $('modal-text').textContent = text;
  $('modal-ok').textContent = okLabel;
  $('modal-cancel').classList.toggle('hidden', !cancel);
  $('modal').classList.remove('hidden');
  $('modal-ok').onclick = () => { $('modal').classList.add('hidden'); onOk?.(); };
  $('modal-cancel').onclick = () => $('modal').classList.add('hidden');
}

// ── Ana menü ve ayarlar ────────────────────
function refreshLobby() {
  $('player-name').value = settings.name;
  for (const k of ['win', 'loss', 'draw']) $(`stat-${k}`).textContent = stats[k];
}
function showError(msg) {
  $('lobby-error').textContent = msg;
  $('lobby-error').classList.remove('hidden');
  setTimeout(() => $('lobby-error').classList.add('hidden'), 3000);
}
function playerName() {
  const name = $('player-name').value.trim();
  if (!name) { showError('Lütfen ismini gir!'); $('player-name').focus(); }
  return name;
}
$('btn-create').onclick = () => {
  const name = playerName();
  if (name) socket.emit('create-room', { name, avatar: settings.avatar, colors: [settings.mine, settings.rival] });
};
$('btn-join-toggle').onclick = () => $('join-section').classList.toggle('hidden');
$('btn-join').onclick = () => {
  const name = playerName();
  if (!name) return;
  const code = $('room-code-input').value.trim();
  if (code.length !== 4) return showError('4 haneli oda kodunu gir!');
  socket.emit('join-room', { code, name, avatar: settings.avatar });
};
$('room-code-input').onkeyup = (e) => { if (e.key === 'Enter') $('btn-join').click(); };
$('btn-help').onclick = () => modal('Nasıl oynanır?',
  'Sırayla bir sütuna pul bırakın. Yatay, dikey ya da çapraz 4 pulu ilk yan yana getiren kazanır.',
  'Anladım', null, false);

let draft;
function picker(id, items, key, render) {
  $(id).replaceChildren(...items.map((item) => {
    const b = document.createElement('button');
    b.type = 'button';
    render(b, item);
    b.classList.toggle('selected', draft[key] === item);
    b.onclick = () => {
      // İki pul aynı renk olamaz: çakışırsa yer değiştir
      const other = { mine: 'rival', rival: 'mine' }[key];
      if (other && draft[other] === item) draft[other] = draft[key];
      draft[key] = item;
      drawPickers();
    };
    return b;
  }));
}
function drawPickers() {
  const dot = (b, c) => { b.className = 'swatch'; b.style.background = PALETTE[c][1]; b.setAttribute('aria-label', c); };
  picker('pick-avatar', AVATARS, 'avatar', (b, a) => { b.textContent = a; });
  picker('pick-mine', Object.keys(PALETTE), 'mine', dot);
  picker('pick-rival', Object.keys(PALETTE), 'rival', dot);
}
$('btn-settings').onclick = () => {
  draft = { ...settings };
  $('set-name').value = settings.name;
  for (const k of Object.keys(TUNES)) $(`snd-${k}`).checked = settings.sounds[k];
  drawPickers();
  showScreen('settings');
};
$('btn-settings-back').onclick = () => showScreen('lobby');
$('btn-save').onclick = () => {
  const sounds = Object.fromEntries(Object.keys(TUNES).map((k) => [k, $(`snd-${k}`).checked]));
  settings = { ...draft, name: $('set-name').value.trim(), sounds };
  store('dbSettings', settings);
  refreshLobby();
  showScreen('lobby');
  toast('Ayarlar kaydedildi');
};

$('btn-copy-code').onclick = () => {
  navigator.clipboard.writeText($('room-code-text').textContent).then(() => toast('Kod kopyalandı ✓'));
};

// ── Ana menüye dönüş ───────────────────────
function goHome() {
  session = null;
  try { sessionStorage.removeItem('dordeBaglaRoom'); } catch { /* yok */ }
  state = null;
  clearTimeout(resultTimer);
  ['game-over-overlay', 'chat-panel', 'modal'].forEach((id) => $(id).classList.add('hidden'));
  $('chat-log').replaceChildren();
  setUnread(0);
  refreshLobby();
  showScreen('lobby');
}
document.querySelectorAll('.leave-btn').forEach((b) => {
  b.onclick = () => modal('Odadan ayrılmak üzeresin', 'Ana menüye dönmek istediğine emin misin?', 'Evet, ayrıl', () => {
    socket.emit('leave-room');
    goHome();
  });
});

// ── Oyun ───────────────────────────────────
let state = null;
let resultTimer;

function paint(colors) {
  colors.forEach((name, i) => {
    const [light, main, dark] = PALETTE[name];
    const root = document.documentElement.style;
    root.setProperty(`--p${i + 1}-light`, light);
    root.setProperty(`--p${i + 1}`, main);
    root.setProperty(`--p${i + 1}-dark`, dark);
  });
}

function render(prev) {
  const { board, you, turn, over, players, lastMove, winCells } = state;
  const rival = players[1 - you];
  const myTurn = turn === you + 1 && !over;
  const moved = lastMove && prev?.board && prev.board[lastMove.row][lastMove.col] === 0;

  paint(state.colors);
  $('name-p1').textContent = `${players[you].avatar} Sen`;
  $('name-p2').textContent = `${rival.avatar} ${rival.name}`;
  $('score-p1').textContent = players[you].score;
  $('score-p2').textContent = rival.score;
  $('score-p1').style.color = `var(--p${you + 1})`;
  $('score-p2').style.color = `var(--p${2 - you})`;

  $('turn-text').textContent = !rival.online ? 'Diğer oyuncu bekleniyor...' : myTurn ? 'Sıra sende!' : 'Rakibin oynuyor...';
  $('turn-dot').classList.toggle('waiting', !rival.online || !myTurn);

  $('board').classList.toggle('my-turn', myTurn);
  $('board').replaceChildren(...board.flatMap((line, row) => line.map((value, col) => {
    const cell = document.createElement('div');
    cell.className = 'cell';
    if (value) cell.classList.add(`player${value}`);
    else if (myTurn) cell.classList.add('hoverable');
    if (moved && row === lastMove.row && col === lastMove.col) cell.classList.add('drop-anim');
    if (winCells?.some(([r, c]) => r === row && c === col)) cell.classList.add('win-cell');
    cell.onclick = () => { if (myTurn) socket.emit('make-move', col); };
    return cell;
  })));
}

function showResult(live) {
  const { winner, you, players } = state;
  const kind = winner === 0 ? 'draw' : winner === you + 1 ? 'win' : 'loss';
  const [emoji, title, sub] = {
    win: ['🎉', 'Kazandın!', 'Tebrikler! 🏆'],
    loss: ['😔', 'Kaybettin!', `${players[1 - you].name} kazandı.`],
    draw: ['🤝', 'Berabere!', 'İyi mücadeleydi!'],
  }[kind];
  $('game-over-emoji').textContent = emoji;
  $('game-over-title').textContent = title;
  $('game-over-subtitle').textContent = sub;
  $('game-over-overlay').classList.remove('hidden');
  updateRematch();
  if (!live) return;
  play(kind);
  if (kind === 'win') launchConfetti();
  stats[kind]++;
  store('dbStats', stats);
}
function updateRematch() {
  $('btn-play-again').style.display = state.voted ? 'none' : '';
  $('rematch-status').textContent = state.voted ? 'Rakip bekleniyor...' : 'Rakip tekrar oynamak istiyor!';
  $('rematch-status').classList.toggle('hidden', !state.voted && !state.rivalWants);
}
$('btn-play-again').onclick = () => socket.emit('play-again');

socket.on('session', (data) => { session = data; store('dordeBaglaRoom', data, sessionStorage); });

socket.on('state', (next) => {
  const prev = state;
  state = next;
  if (next.players.length < 2) {
    clearTimeout(resultTimer);
    $('game-over-overlay').classList.add('hidden');
    $('chat-panel').classList.add('hidden');
    $('room-code-text').textContent = next.code;
    showScreen('waiting');
    return;
  }
  if (prev && prev.players.length < 2) play('join');
  if (!prev && next.you === 1) play('join');
  render(prev);
  showScreen('game');
  if (!next.over) {
    clearTimeout(resultTimer);
    $('game-over-overlay').classList.add('hidden');
  } else if (prev && !prev.over && prev.players.length === 2) {
    // Taş düşsün, 4'lü parlasın, sonra sonuç
    resultTimer = setTimeout(() => showResult(true), 2500);
  } else if (!prev) {
    showResult(false);
  } else if (!$('game-over-overlay').classList.contains('hidden')) {
    updateRematch();
  }
});

socket.on('notice', toast);
socket.on('join-error', showError);
socket.on('rejoin-error', () => { goHome(); showError('Oda kapanmış, yeni bir oda kur.'); });

// ── Sohbet ─────────────────────────────────
let unread = 0;
function setUnread(n) {
  unread = n;
  $('chat-badge').textContent = n;
  $('chat-badge').classList.toggle('hidden', !n);
}
$('btn-chat').onclick = () => {
  $('chat-panel').classList.remove('hidden');
  setUnread(0);
  $('chat-log').scrollTop = $('chat-log').scrollHeight;
};
$('btn-chat-close').onclick = () => $('chat-panel').classList.add('hidden');
$('emoji-row').replaceChildren(...EMOJIS.map((e) => {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = e;
  b.onclick = () => socket.emit('chat', e);
  return b;
}));
$('chat-form').onsubmit = (e) => {
  e.preventDefault();
  const text = $('chat-input').value.trim();
  if (!text || !socket.connected) return;
  socket.emit('chat', text);
  $('chat-input').value = '';
};
socket.on('chat', ({ from, text, name }) => {
  const mine = from === state?.you;
  const line = document.createElement('div');
  line.className = `msg${mine ? ' mine' : ''}`;
  line.textContent = text;
  $('chat-log').appendChild(line);
  $('chat-log').scrollTop = $('chat-log').scrollHeight;
  if (!mine && $('chat-panel').classList.contains('hidden')) {
    setUnread(unread + 1);
    toast(`${name}: ${text}`);
  }
});

// ── Confetti ───────────────────────────────
function launchConfetti() {
  const container = document.createElement('div');
  container.className = 'confetti-container';
  document.body.appendChild(container);

  const colors = ['#ff3b4a', '#ffb020', '#34d058', '#3b82f6', '#a855f7', '#ec4899'];

  for (let i = 0; i < 60; i++) {
    const piece = document.createElement('div');
    piece.className = 'confetti-piece';
    piece.style.left = Math.random() * 100 + '%';
    piece.style.background = colors[Math.floor(Math.random() * colors.length)];
    piece.style.width = (Math.random() * 8 + 5) + 'px';
    piece.style.height = (Math.random() * 8 + 5) + 'px';
    piece.style.borderRadius = Math.random() > 0.5 ? '50%' : '2px';
    piece.style.animationDuration = (Math.random() * 2 + 1.5) + 's';
    piece.style.animationDelay = (Math.random() * 0.8) + 's';
    container.appendChild(piece);
  }

  setTimeout(() => container.remove(), 4000);
}

// ── Bağlantı ───────────────────────────────
function banner(text) {
  let el = $('connection-banner');
  if (!el) {
    el = document.createElement('div');
    el.id = 'connection-banner';
    document.body.prepend(el);
  }
  el.textContent = text;
  el.classList.toggle('hidden', !text);
}
socket.on('connect', () => {
  $('boot-screen').classList.add('hidden');
  banner('');
  if (session) socket.emit('rejoin-room', session);
});
socket.on('disconnect', () => banner('İnternet bağlantın koptu, tekrar deneniyor...'));
setTimeout(() => { $('boot-text').textContent = 'Sunucu uyanıyor, bir dakika kadar sürebilir...'; }, 5000);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && !socket.connected) socket.connect();
});

refreshLobby();
