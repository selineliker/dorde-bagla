const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');
const { randomUUID } = require('crypto');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*' },
  // Render proxy arkasında güvenilir bağlantı için
  pingTimeout: 20000,
  pingInterval: 25000,
  transports: ['polling', 'websocket'],
  allowUpgrades: true,
});

app.use(express.static(path.join(__dirname, 'public')));

// Render health check — 502 hatalarını önler
app.get('/health', (req, res) => {
  res.status(200).json({ status: 'ok', rooms: rooms.size });
});

// ── Oyun odaları ──────────────────────────────────────────
const rooms = new Map();

function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return rooms.has(code) ? generateRoomCode() : code;
}

function createEmptyBoard() {
  // 7 satır x 6 sütun, 0 = boş, 1 = oyuncu1, 2 = oyuncu2
  return Array.from({ length: 7 }, () => Array(6).fill(0));
}

function checkWin(board, player) {
  const rows = 7, cols = 6;
  const directions = [
    [0, 1],   // yatay
    [1, 0],   // dikey
    [1, 1],   // çapraz sağ-aşağı
    [1, -1],  // çapraz sol-aşağı
  ];

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (board[r][c] !== player) continue;

      for (const [dr, dc] of directions) {
        const cells = [[r, c]];
        let valid = true;
        for (let i = 1; i < 4; i++) {
          const nr = r + dr * i;
          const nc = c + dc * i;
          if (nr < 0 || nr >= rows || nc < 0 || nc >= cols || board[nr][nc] !== player) {
            valid = false;
            break;
          }
          cells.push([nr, nc]);
        }
        if (valid) return cells;
      }
    }
  }
  return null;
}

function isBoardFull(board) {
  return board[0].every(cell => cell !== 0);
}

function dropPiece(board, col, player) {
  for (let row = 6; row >= 0; row--) {
    if (board[row][col] === 0) {
      board[row][col] = player;
      return row;
    }
  }
  return -1;
}

// ── Socket.io olayları ────────────────────────────────────
const COLORS = ['red', 'yellow', 'green', 'blue', 'purple', 'pink', 'orange'];
const clean = (v, n) => String(v ?? '').trim().slice(0, n);
const ICONS = ['', '🦊', '🐱', '🐶', '🐼', '🦁', '🐸', '🦄', '🐧', '🐙', '🦋', '👑', '🔥', '⚡', '⭐', '🌙', '🍀', '🍓', '⚽', '🎮', '🚀', '🎧'];

function newPlayer(socket, data) {
  return {
    id: socket.id,
    token: randomUUID(),
    name: clean(data.name, 15) || 'Oyuncu',
    avatar: ICONS.includes(data.avatar) ? data.avatar : '',
    device: clean(data.device, 40),
    online: true,
    timer: null,
  };
}

function resetBoard(room, turn) {
  Object.assign(room, { board: createEmptyBoard(), currentTurn: turn, winner: null, winCells: null,
    lastMove: null, over: false, votes: new Set() });
}

// Her oyuncuya odanın güncel hâlini gönder
function sync(room) {
  room.players.forEach((p, you) => {
    io.to(p.id).emit('state', {
      code: room.code, you, colors: room.colors, wins: room.wins, draws: room.draws, board: room.board, turn: room.currentTurn,
      over: room.over, winner: room.winner, winCells: room.winCells, lastMove: room.lastMove,
      voted: room.votes.has(p.token),
      rivalWants: room.players.some((o) => o !== p && room.votes.has(o.token)),
      players: room.players.map((o) => ({ name: o.name, avatar: o.avatar, online: o.online })),
    });
  });
}

// Rakip beklerken 10 dk, oyun sırasında 60 sn tanı
function arm(room, player) {
  clearTimeout(player.timer);
  player.timer = setTimeout(() => removePlayer(room, player), room.players.length < 2 ? 10 * 60000 : 60000);
}

function removePlayer(room, player) {
  const i = room.players.indexOf(player);
  if (i === -1) return;
  clearTimeout(player.timer);
  room.players.splice(i, 1);
  if (!room.players.length) return rooms.delete(room.code);

  // Kalan oyuncu odanın sahibi olur, pul rengi değişmez
  const rest = room.players[0];
  if (i === 0) { room.colors.reverse(); room.wins.reverse(); }
  resetBoard(room, 1);
  if (!rest.online) arm(room, rest);
  io.to(rest.id).emit('notice', `${player.name} oyundan ayrıldı`);
  sync(room);
}

io.on('connection', (socket) => {
  const current = () => {
    const room = rooms.get(socket.data.code);
    const player = room?.players.find((p) => p.token === socket.data.token && p.id === socket.id);
    return player ? { room, player, index: room.players.indexOf(player) } : {};
  };

  const enter = (room, player) => {
    socket.data = { code: room.code, token: player.token };
    socket.join(room.code);
    socket.emit('session', { code: room.code, token: player.token });
  };

  const leave = () => {
    const { room, player } = current();
    if (!room) return;
    socket.leave(room.code);
    socket.data = {};
    removePlayer(room, player);
  };

  socket.on('create-room', (data) => {
    leave();
    const player = newPlayer(socket, data || {});
    let colors = [data?.colors?.[0], data?.colors?.[1]];
    if (!colors.every((c) => COLORS.includes(c)) || colors[0] === colors[1]) colors = ['red', 'yellow'];
    const room = { code: generateRoomCode(), players: [player], colors, wins: [0, 0], draws: 0 };
    resetBoard(room, 1);
    rooms.set(room.code, room);
    enter(room, player);
    sync(room);
  });

  socket.on('join-room', (data) => {
    const room = rooms.get(clean(data?.code, 4).toUpperCase());
    if (!room) return socket.emit('join-error', 'Oda bulunamadı! Kodu kontrol edin.');

    // Aynı telefon tekrar giriyorsa ikinci oyuncu sayma, eski yerine oturt
    const device = clean(data.device, 40);
    const own = device && room.players.find((p) => p.device === device);
    if (own) {
      if (own.id !== socket.id) { leave(); io.to(own.id).emit('rejoin-error'); }
      clearTimeout(own.timer);
      Object.assign(own, { id: socket.id, online: true, name: clean(data.name, 15) || own.name });
      enter(room, own);
      return sync(room);
    }

    const away = room.players.findIndex((p) => !p.online);
    if (room.players.length >= 2 && away === -1) return socket.emit('join-error', 'Oda dolu!');
    leave();
    const player = newPlayer(socket, data);
    if (room.players.length >= 2) {
      // Oda "dolu" ama biri bağlı değil: yerini yeni gelen alır
      clearTimeout(room.players[away].timer);
      room.players[away] = player;
      resetBoard(room, 1);
    } else {
      room.players.push(player);
    }
    room.players.filter((p) => !p.online).forEach((p) => arm(room, p));
    enter(room, player);
    sync(room);
  });

  socket.on('rejoin-room', (data) => {
    const room = rooms.get(data?.code);
    const player = room?.players.find((p) => p.token === data.token);
    if (!player) return socket.emit('rejoin-error');
    clearTimeout(player.timer);
    Object.assign(player, { id: socket.id, online: true });
    enter(room, player);
    sync(room);
  });

  socket.on('leave-room', leave);

  socket.on('make-move', (col) => {
    const { room, index } = current();
    if (!room || room.over || room.players.length < 2) return;
    const me = index + 1;
    if (room.currentTurn !== me || !Number.isInteger(col) || col < 0 || col > 5) return;
    const row = dropPiece(room.board, col, me);
    if (row === -1) return;
    room.lastMove = { row, col };
    room.winCells = checkWin(room.board, me);
    if (room.winCells) {
      room.over = true;
      room.winner = me;
      room.wins[index]++;
    } else if (isBoardFull(room.board)) {
      room.over = true;
      room.winner = 0;
      room.draws++;
    } else {
      room.currentTurn = 3 - me;
    }
    sync(room);
  });

  socket.on('play-again', () => {
    const { room, player } = current();
    if (!room || !room.over) return;
    room.votes.add(player.token);
    if (room.votes.size === 2) resetBoard(room, room.winner ? 3 - room.winner : 3 - room.currentTurn);
    sync(room);
  });

  socket.on('typing', (on) => {
    const { room } = current();
    if (room) socket.to(room.code).emit('typing', !!on);
  });

  socket.on('chat', (text) => {
    const { room, index, player } = current();
    const msg = clean(text, 120);
    if (!room || !msg || Date.now() - (player.lastChat || 0) < 500) return;
    player.lastChat = Date.now();
    io.to(room.code).emit('chat', { from: index, text: msg, name: player.name });
  });

  socket.on('disconnect', () => {
    const { room, player } = current();
    if (!room) return;
    player.online = false;
    arm(room, player);
    sync(room);
  });
});

// ── Sunucuyu başlat ───────────────────────────────────────
const PORT = process.env.PORT || 3000;
server.listen(PORT, '0.0.0.0', () => {
  console.log(`🎮 Dörde Bağla sunucusu çalışıyor — Port: ${PORT}`);
});
