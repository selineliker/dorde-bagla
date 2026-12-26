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
const ICONS = ['', '🦊', '🐱', '🐶', '🐼', '🦁', '🐸', '🦄', '🐧', '🐙', '🦋', '👑', '🔥', '⚡', '⭐', '🌙', '🍀', '🍓', '⚽', '🎮', '🚀', '🎧'];
const EMOJIS = ['😂', '😍', '😎', '😢', '😡', '👏', '👍', '🔥', '🎉', '🤔'];

// ── Kalıcı ayarlar (telefonda saklanır) ────
function load(key, defaults) {
  try { return { ...defaults, ...JSON.parse(localStorage.getItem(key)) }; } catch { return { ...defaults }; }
}
function store(key, value, box = localStorage) {
  try { box.setItem(key, JSON.stringify(value)); } catch { /* gizli sekme */ }
}
const SOUNDS = { win: true, loss: true, draw: true, join: true, drop: true, click: true, send: true, receive: true };
let settings = load('dbSettings', { name: '', icon: '', mine: 'red', rival: 'yellow', sounds: {} });
settings.sounds = { ...SOUNDS, ...settings.sounds };
// Telefon kimliği: aynı telefon odaya iki kişi gibi giremesin
const device = load('dbDevice', { id: Math.random().toString(36).slice(2) + Date.now().toString(36) });
store('dbDevice', device);
let session = null;
try { session = JSON.parse(localStorage.getItem('dordeBaglaRoom')); } catch { /* yok */ }

// ── Sesler (dosyasız, telefonda üretilir) ──
let audio;
document.addEventListener('pointerdown', () => {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return;
  audio = audio || new Ctx();
  if (audio.state !== 'running') audio.resume();
});
const TUNES = { win: [523, 659, 784, 1047], loss: [392, 330, 262, 196], draw: [440, 440, 440], join: [660, 880],
  drop: [240, 150], click: [900], send: [700, 1050], receive: [1175, 880, 1175] };
function play(kind) {
  if (!settings.sounds[kind] || !audio) return;
  const soft = kind === 'click';
  const step = ['drop', 'click', 'send', 'receive'].includes(kind) ? 0.07 : 0.15;
  TUNES[kind].forEach((freq, i) => {
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    const t = audio.currentTime + i * step;
    osc.type = soft ? 'sine' : 'triangle';
    osc.frequency.value = soft ? 520 : freq;
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(soft ? 0.05 : 0.2, t + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, t + step + 0.1);
    osc.connect(gain).connect(audio.destination);
    osc.start(t);
    osc.stop(t + step + 0.1);
  });
}

// Ses anahtarları "Kaydet"e basmadan hemen geçerli olsun
document.addEventListener('change', (e) => {
  if (!e.target.id.startsWith('snd-')) return;
  settings.sounds[e.target.id.slice(4)] = e.target.checked;
  store('dbSettings', settings);
});
document.addEventListener('click', (e) => {
  if (e.target.closest('button, .toggle input') && !e.target.closest('.chat')) play('click');
});
function face(el, player) {
  el.textContent = player.avatar || player.name.charAt(0).toLocaleUpperCase('tr');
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
  if (name) socket.emit('create-room', { name, avatar: settings.icon, device: device.id, colors: [settings.mine, settings.rival] });
};
$('btn-join-toggle').onclick = () => $('join-section').classList.toggle('hidden');
$('btn-join').onclick = () => {
  const name = playerName();
  if (!name) return;
  const code = $('room-code-input').value.trim();
  if (code.length !== 4) return showError('4 haneli oda kodunu gir!');
  socket.emit('join-room', { code, name, avatar: settings.icon, device: device.id });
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
  picker('pick-avatar', ICONS, 'icon', (b, a) => { b.textContent = a || 'Aa'; b.title = a ? '' : 'Simge yok (ismin baş harfi)'; });
  picker('pick-mine', Object.keys(PALETTE), 'mine', dot);
  picker('pick-rival', Object.keys(PALETTE), 'rival', dot);
}
$('btn-settings').onclick = () => {
  draft = { ...settings };
  $('set-name').value = settings.name;
  for (const k of Object.keys(SOUNDS)) $(`snd-${k}`).checked = settings.sounds[k];
  drawPickers();
  showScreen('settings');
};
$('btn-settings-back').onclick = () => showScreen('lobby');
$('btn-save').onclick = () => {
  const sounds = Object.fromEntries(Object.keys(SOUNDS).map((k) => [k, $(`snd-${k}`).checked]));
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
  try { localStorage.removeItem('dordeBaglaRoom'); } catch { /* yok */ }
  state = null;
  clearTimeout(resultTimer);
  ['game-over-overlay', 'modal'].forEach((id) => $(id).classList.add('hidden'));
  toggleChat(false);
  clearBubble();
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
  $('name-p1').textContent = 'Sen';
  $('name-p2').textContent = rival.name;
  face($('av-p1'), players[you]);
  face($('av-p2'), rival);
  $('av-p1').style.borderColor = `var(--p${you + 1})`;
  $('av-p2').style.borderColor = `var(--p${2 - you})`;
  $('score-p1').textContent = $('t-win').textContent = state.wins[you];
  $('score-p2').textContent = $('t-loss').textContent = state.wins[1 - you];
  $('t-draw').textContent = state.draws;
  if (moved) setTimeout(() => play('drop'), 350);
  $('score-p1').style.color = `var(--p${you + 1})`;
  $('score-p2').style.color = `var(--p${2 - you})`;

  $('turn-text').textContent = !rival.online ? 'Diğer oyuncu bekleniyor...' : myTurn ? 'Sıra sende!' : 'Rakibin oynuyor...';
  $('turn-dot').classList.toggle('waiting', !rival.online || !myTurn);

  $('board').classList.toggle('my-turn', myTurn);
  $('board').replaceChildren(...board.flatMap((line, row) => line.map((value, col) => {
    const cell = document.createElement('div');
    cell.className = 'cell';
    if (value) {
      // Delik yerinde durur, pul içine konur
      const disc = document.createElement('span');
      disc.className = `disc d${value}`;
      if (moved && row === lastMove.row && col === lastMove.col) {
        disc.classList.add('fall');
        disc.style.setProperty('--rows', row + 1);
      }
      if (winCells?.some(([r, c]) => r === row && c === col)) disc.classList.add('win');
      cell.appendChild(disc);
    } else if (myTurn) cell.classList.add('hoverable');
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
}
function updateRematch() {
  $('btn-play-again').style.display = state.voted ? 'none' : '';
  $('rematch-status').textContent = state.voted ? 'Rakip bekleniyor...' : 'Rakip tekrar oynamak istiyor!';
  $('rematch-status').classList.toggle('hidden', !state.voted && !state.rivalWants);
}
$('btn-play-again').onclick = () => socket.emit('play-again');

socket.on('session', (data) => { session = data; store('dordeBaglaRoom', data); });

socket.on('state', (next) => {
  const prev = state;
  state = next;
  if (next.players.length < 2) {
    clearTimeout(resultTimer);
    $('game-over-overlay').classList.add('hidden');
    toggleChat(false);
    clearBubble();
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
socket.on('rejoin-error', () => {
  const wasPlaying = state;
  goHome();
  if (wasPlaying) showError('Oda kapanmış, yeni bir oda kur.');
});

// ── Sohbet ─────────────────────────────────
const say = (text) => { if (socket.connected) { socket.emit('chat', text); play('send'); } };

// Sıra yazısının altındaki düşünce balonu: gelen mesaj ya da "yazıyor" noktaları
let bubbleText = '';
let bubbleMine = false;
let rivalTyping = false;
let bubbleTimer;
let typingTimer;
let typingSent = 0;
function drawBubble() {
  const el = $('bubble');
  el.classList.toggle('hidden', !bubbleText && !rivalTyping);
  el.classList.toggle('mine', !!bubbleText && bubbleMine);
  if (bubbleText) el.textContent = bubbleText;
  else if (rivalTyping) el.innerHTML = '<span class="dots" aria-label="Rakibin yazıyor"><i></i><i></i><i></i></span>';
}
function clearBubble() {
  bubbleText = '';
  rivalTyping = false;
  clearTimeout(bubbleTimer);
  clearTimeout(typingTimer);
  drawBubble();
}
function sendTyping(on) {
  if (on && Date.now() - typingSent < 1500) return;
  typingSent = on ? Date.now() : 0;
  if (socket.connected) socket.emit('typing', on);
}
function toggleChat(open) {
  $('chat-form').classList.toggle('hidden', !open);
  $('emoji-row').classList.toggle('hidden', !open);
  if (!open) { $('chat-input').blur(); sendTyping(false); }
}
$('btn-chat').onclick = () => toggleChat($('chat-form').classList.contains('hidden'));
// Emojiye ya da Gönder'e basınca klavye kapanmasın
document.querySelector('.composer').addEventListener('pointerdown', (e) => {
  if (e.target.closest('#emoji-row button, #chat-form button')) e.preventDefault();
});
$('chat-input').oninput = () => sendTyping(!!$('chat-input').value.trim());
$('chat-input').onblur = () => sendTyping(false);
socket.on('typing', (on) => {
  rivalTyping = on;
  clearTimeout(typingTimer);
  if (on) typingTimer = setTimeout(() => { rivalTyping = false; drawBubble(); }, 3000);
  drawBubble();
});
$('emoji-row').replaceChildren(...EMOJIS.map((e) => {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = e;
  b.onclick = () => say(e);
  return b;
}));
$('chat-form').onsubmit = (e) => {
  e.preventDefault();
  const text = $('chat-input').value.trim();
  if (!text || !socket.connected) return;
  say(text);
  sendTyping(false);
  $('chat-input').value = '';
};
socket.on('chat', ({ from, text }) => {
  bubbleMine = from === state?.you;
  if (!bubbleMine) { play('receive'); rivalTyping = false; }
  bubbleText = text;
  clearTimeout(bubbleTimer);
  bubbleTimer = setTimeout(() => { bubbleText = ''; drawBubble(); }, 3500);
  drawBubble();
});

// ── Tahta boş alanı doldursun ──────────────
function fitBoard() {
  const area = document.querySelector('#game-screen .board-wrapper');
  const board = $('board');
  const maxW = area.clientWidth;
  const maxH = area.clientHeight;
  if (!maxW || !maxH) return;
  board.style.height = 'auto';
  let width = maxW;
  board.style.width = `${width}px`;
  for (let i = 0; i < 3 && board.offsetHeight > maxH; i++) {
    width = Math.floor(width * maxH / board.offsetHeight);
    board.style.width = `${width}px`;
  }
  // Yükseklik artıyorsa satır aralarını açarak doldur
  board.style.height = `${Math.min(maxH, Math.floor(board.offsetHeight * 1.3))}px`;
}
new ResizeObserver(fitBoard).observe(document.querySelector('#game-screen .board-wrapper'));
new MutationObserver(fitBoard).observe($('board'), { childList: true });

// Klavye açılınca tahta altında kalmasın
window.visualViewport?.addEventListener('resize', () => {
  const view = window.visualViewport;
  const keyboard = window.innerHeight - view.height > 150;
  const screen = $('game-screen');
  screen.style.height = keyboard ? `${view.height}px` : '';
  screen.classList.toggle('typing', keyboard);
  if (keyboard) window.scrollTo(0, 0);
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
socket.on('disconnect', () => banner('Tekrar bağlanıyorsunuz...'));
setTimeout(() => { $('boot-text').textContent = 'Sunucu uyanıyor, bir dakika kadar sürebilir...'; }, 5000);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && !socket.connected) socket.connect();
});

refreshLobby();
