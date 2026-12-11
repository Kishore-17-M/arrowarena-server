// ArrowArena Multiplayer Server (Zero-dependency Node.js WebSocket server)
// Run: node server.js
const http = require('http');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const os = require('os');

const PORT = process.env.PORT || 8080;
const ARENA_RADIUS = 2100;
const BASE_SPEED = 230;
const BOOST_SPEED = 395;
const TURN_SPEED = 4.3;
const TRAIL_STEP = 12;
const ORB_COUNT = 220;
const MIN_BOOST_SCORE = 120;

const SKINS = [
  { head: '#4deeea', tail: '#00b4ff', fx: 'neon', line: 'beam' },     { head: '#ff5722', tail: '#ff9800', fx: 'fire', line: 'wave' },
  { head: '#40c4ff', tail: '#0091ea', fx: 'ice', line: 'stars' },     { head: '#b388ff', tail: '#7c4dff', fx: 'electric', line: 'thunder' },
  { head: '#76ff03', tail: '#00e676', fx: 'toxic', line: 'balls' },   { head: '#ff4081', tail: '#7c4dff', fx: 'cosmic', line: 'stars' },
  { head: '#18ffff', tail: '#00b0ff', fx: 'arc', line: 'dash' },      { head: '#64ffda', tail: '#ff4081', fx: 'hologram', line: 'dash' },
  { head: '#ffd740', tail: '#ff9100', fx: 'solar', line: 'beam' },    { head: '#aa00ff', tail: '#4a148c', fx: 'shadow', line: 'wave' },
  { head: '#ff80ab', tail: '#f50057', fx: 'sakura', line: 'wave' },   { head: '#00e5ff', tail: '#006064', fx: 'aqua', line: 'balls' },
  { head: '#e040fb', tail: '#3d5afe', fx: 'galaxy', line: 'rings' },  { head: '#ff1744', tail: '#ff6d00', fx: 'dragon', line: 'thunder' },
  { head: '#ffea00', tail: '#ffab00', fx: 'runic', line: 'rings' },   { head: '#8c9eff', tail: '#536dfe', fx: 'pixel', line: 'pixel' },
  { head: '#00e5ff', tail: '#0091ea', fx: 'cyber', line: 'dash' },    { head: '#ffffff', tail: '#ff4081', fx: 'rainbow', line: 'wave' },
  { head: '#d500f9', tail: '#311b92', fx: 'void', line: 'rings' },    { head: '#ffe57f', tail: '#ffb300', fx: 'gold', line: 'beam' },
  { head: '#ff6d00', tail: '#d500f9', fx: 'fire', line: 'thunder' },  { head: '#ffffff', tail: '#00e5ff', fx: 'rainbow', line: 'balls' },
  { head: '#80d8ff', tail: '#00b0ff', fx: 'ice', line: 'helix' },     { head: '#ff80ab', tail: '#ff4081', fx: 'sakura', line: 'helix' },
  { head: '#ffd740', tail: '#ffab00', fx: 'gold', line: 'rings' },    { head: '#76ff03', tail: '#00b0ff', fx: 'toxic', line: 'thunder' },
  { head: '#00e5ff', tail: '#7c4dff', fx: 'arc', line: 'dash' },      { head: '#f48fb1', tail: '#7c4dff', fx: 'cosmic', line: 'stars' },
  { head: '#b388ff', tail: '#311b92', fx: 'void', line: 'balls' },    { head: '#ff1744', tail: '#ffea00', fx: 'solar', line: 'helix' },
  { head: '#ff1744', tail: '#ffd600', fx: 'electric', line: 'thunder' }, { head: '#ff3d00', tail: '#ffd740', fx: 'arc', line: 'dash' },
  { head: '#ffd740', tail: '#283593', fx: 'void', line: 'wave' },     { head: '#00e676', tail: '#00c853', fx: 'runic', line: 'rings' },
  { head: '#ff1744', tail: '#2979ff', fx: 'neon', line: 'helix' },    { head: '#40c4ff', tail: '#e1f5fe', fx: 'ice', line: 'thunder' },
  { head: '#ff9100', tail: '#ffea00', fx: 'runic', line: 'rings' },   { head: '#2979ff', tail: '#ff1744', fx: 'solar', line: 'beam' },
  { head: '#76ff03', tail: '#aa00ff', fx: 'toxic', line: 'balls' },   { head: '#ffd740', tail: '#ff4081', fx: 'cosmic', line: 'stars' }
];
const ORB_COLORS = ['#4deeea', '#ff6b6b', '#ffe066', '#cc5de8', '#51cf66'];

let nextId = 1;
const clients = new Map();
const orbs = [];
const feed = [];

function rand(a, b) { return a + Math.random() * (b - a); }
function angleDiff(a, b) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

function spawnOrb(x, y, value = 6, color = null) {
  if (x === undefined) {
    const r = Math.sqrt(Math.random()) * (ARENA_RADIUS - 80);
    const a = Math.random() * Math.PI * 2;
    x = Math.cos(a) * r; y = Math.sin(a) * r;
  }
  orbs.push({
    x: Math.round(x), y: Math.round(y),
    r: value >= 20 ? 7.2 : value >= 12 ? 5.8 : 4.2,
    value, color: color || ORB_COLORS[Math.floor(Math.random() * ORB_COLORS.length)]
  });
}
for (let i = 0; i < ORB_COUNT; i++) spawnOrb();

const BOT_NAMES = ['Cobalt', 'Byte', 'Nova', 'Orion', 'Noodle', 'Glitch', 'Phantom', 'Vortex', 'Pulse', 'Zephyr', 'Apex', 'Spark'];
const bots = [];
function createBotArrow(i) {
  const b = createPlayerArrow('bot_' + i, BOT_NAMES[i % BOT_NAMES.length], Math.floor(Math.random() * SKINS.length));
  b.isBot = true;
  b.aiTimer = 0;
  b.score = Math.floor(rand(100, 650));
  b.peakScore = b.score;
  return b;
}
for (let i = 0; i < 12; i++) bots.push(createBotArrow(i));

function updateBot(bot, active, dt) {
  bot.aiTimer -= dt;
  if (Math.hypot(bot.x, bot.y) > ARENA_RADIUS - 260) {
    bot.targetAngle = Math.atan2(-bot.y, -bot.x);
    bot.boosting = false;
    return;
  }
  let danger = null, dangerDist = 165;
  for (const other of active) {
    if (!other.alive || other === bot) continue;
    for (let i = 0; i < other.path.length; i += 2) {
      const pt = other.path[i], d = Math.hypot(pt.x - bot.x, pt.y - bot.y);
      if (d < dangerDist) { dangerDist = d; danger = pt; }
    }
  }
  if (danger) {
    bot.targetAngle = Math.atan2(bot.y - danger.y, bot.x - danger.x);
    bot.boosting = bot.score > MIN_BOOST_SCORE + 40 && dangerDist < 95;
    return;
  }
  if (bot.aiTimer <= 0) {
    bot.aiTimer = rand(0.4, 1.1);
    let bestOrb = null, bestW = -1;
    for (let i = 0; i < orbs.length; i += 2) {
      const o = orbs[i], d = Math.hypot(o.x - bot.x, o.y - bot.y);
      if (d < 400) {
        const w = o.value / (d + 40);
        if (w > bestW) { bestW = w; bestOrb = o; }
      }
    }
    if (bestOrb) {
      bot.targetAngle = Math.atan2(bestOrb.y - bot.y, bestOrb.x - bot.x);
      bot.boosting = bestOrb.value >= 18 && bot.score > MIN_BOOST_SCORE + 60;
    } else {
      bot.targetAngle += rand(-1.0, 1.0);
      bot.boosting = false;
    }
  }
}
function createPlayerArrow(id, name, skinIdx) {
  const r = Math.sqrt(Math.random()) * (ARENA_RADIUS - 400);
  const a = Math.random() * Math.PI * 2;
  const x = Math.cos(a) * r, y = Math.sin(a) * r;
  const angle = Math.random() * Math.PI * 2;
  const col = SKINS[(skinIdx || 0) % SKINS.length];
  const arrow = {
    id, name: String(name || 'Player').slice(0, 14),
    skin: skinIdx || 0,
    x, y, angle, targetAngle: angle,
    score: 100, peakScore: 100, kills: 0,
    boosting: false, boostDrop: 0,
    headColor: col.head, tailColor: col.tail, fx: col.fx, line: col.line,
    path: [], alive: true, spawnShield: 1.5
  };
  for (let i = 0; i < 12; i++) {
    arrow.path.push({ x: x - Math.cos(angle) * i * TRAIL_STEP, y: y - Math.sin(angle) * i * TRAIL_STEP });
  }
  return arrow;
}

function sendWs(socket, data) {
  if (socket.destroyed) return;
  const json = Buffer.from(JSON.stringify(data));
  const len = json.length;
  let header;
  if (len < 126) {
    header = Buffer.from([0x81, len]);
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x81; header[1] = 126; header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x81; header[1] = 127; header.writeBigUInt64BE(BigInt(len), 2);
  }
  try { socket.write(Buffer.concat([header, json])); } catch (_) {}
}

function parseFrames(buffer, onMessage) {
  let offset = 0;
  while (offset + 2 <= buffer.length) {
    const b1 = buffer[offset];
    const b2 = buffer[offset + 1];
    const opcode = b1 & 0x0f;
    const masked = (b2 & 0x80) !== 0;
    let len = b2 & 0x7f;
    let pos = offset + 2;
    if (len === 126) {
      if (pos + 2 > buffer.length) break;
      len = buffer.readUInt16BE(pos); pos += 2;
    } else if (len === 127) {
      if (pos + 8 > buffer.length) break;
      len = Number(buffer.readBigUInt64BE(pos)); pos += 8;
    }
    const maskLen = masked ? 4 : 0;
    if (pos + maskLen + len > buffer.length) break;
    const mask = masked ? buffer.slice(pos, pos + 4) : null;
    pos += maskLen;
    const payload = Buffer.alloc(len);
    for (let i = 0; i < len; i++) {
      payload[i] = masked ? (buffer[pos + i] ^ mask[i % 4]) : buffer[pos + i];
    }
    offset = pos + len;
    if (opcode === 0x8) return { rest: Buffer.alloc(0), closed: true };
    if (opcode === 0x1) onMessage(payload.toString('utf8'));
  }
  return { rest: buffer.slice(offset), closed: false };
}

const server = http.createServer((req, res) => {
  const htmlPath = path.join(__dirname, '..', 'assets', 'index.html');
  fs.readFile(htmlPath, (err, data) => {
    if (err) {
      res.writeHead(200, { 'Content-Type': 'text/plain' });
      res.end('ArrowArena Multiplayer Server Running');
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(data);
  });
});

server.on('upgrade', (req, socket) => {
  const key = req.headers['sec-websocket-key'];
  if (!key) { socket.destroy(); return; }
  const accept = crypto.createHash('sha1')
    .update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11')
    .digest('base64');
  socket.write(
    'HTTP/1.1 101 Switching Protocols\r\n' +
    'Upgrade: websocket\r\n' +
    'Connection: Upgrade\r\n' +
    `Sec-WebSocket-Accept: ${accept}\r\n\r\n`
  );

  const id = String(nextId++);
  const client = { id, socket, arrow: null, buf: Buffer.alloc(0) };
  clients.set(id, client);
  sendWs(socket, { type: 'welcome', id });

  socket.on('data', (chunk) => {
    client.buf = Buffer.concat([client.buf, chunk]);
    const res = parseFrames(client.buf, (msg) => {
      try {
        const data = JSON.parse(msg);
        if (data.type === 'join') {
          client.arrow = createPlayerArrow(id, data.name, data.skin);
        } else if (data.type === 'input' && client.arrow && client.arrow.alive) {
          if (typeof data.angle === 'number') client.arrow.targetAngle = data.angle;
          client.arrow.boosting = !!data.boosting && client.arrow.score > MIN_BOOST_SCORE;
        }
      } catch (_) {}
    });
    client.buf = res.rest;
    if (res.closed) socket.end();
  });

  const cleanup = () => { clients.delete(id); };
  socket.on('close', cleanup);
  socket.on('error', cleanup);
});

function eliminate(victim, killer, reason) {
  if (!victim.alive) return;
  victim.alive = false;
  const dropVal = Math.max(14, Math.min(35, Math.round(victim.score / Math.max(8, victim.path.length / 2))));
  for (let i = 0; i < victim.path.length; i += 2) {
    if (orbs.length < 400) spawnOrb(victim.path[i].x + rand(-10, 10), victim.path[i].y + rand(-10, 10), dropVal, victim.headColor);
  }
  if (killer && killer !== victim) {
    killer.kills += 1;
    feed.unshift({ text: `${victim.name} crashed into ${killer.name}`, life: 3.2 });
  } else if (reason === 'headon') {
    feed.unshift({ text: `${victim.name} crashed head-on!`, life: 3.2 });
  } else if (reason === 'coil') {
    feed.unshift({ text: `${victim.name} overheated from coiling!`, life: 3.2 });
  } else {
    feed.unshift({ text: `${victim.name} hit the arena barrier`, life: 3.2 });
  }
  if (feed.length > 3) feed.pop();

  const c = clients.get(victim.id);
  if (c) sendWs(c.socket, { type: 'dead', reason, killer: killer ? killer.name : null, peakScore: Math.floor(victim.peakScore), kills: victim.kills });
  if (victim.isBot) {
    setTimeout(() => {
      const idx = bots.indexOf(victim);
      if (idx !== -1) bots[idx] = createBotArrow(idx);
    }, 1500);
  }
}

let last = Date.now();
setInterval(() => {
  const now = Date.now();
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;

  const active = [];
  for (const c of clients.values()) {
    if (c.arrow && c.arrow.alive) active.push(c.arrow);
  }
  for (const b of bots) {
    if (b.alive) active.push(b);
  }

  for (const a of active) {
    if (a.spawnShield > 0) a.spawnShield = Math.max(0, a.spawnShield - dt);
    if (a.isBot) updateBot(a, active, dt);
    const diff = angleDiff(a.angle, a.targetAngle);
    const maxTurn = TURN_SPEED * dt;
    const appliedTurn = Math.max(-maxTurn, Math.min(maxTurn, diff));
    a.angle += appliedTurn;

    const turnDir = appliedTurn > 0.01 ? 1 : appliedTurn < -0.01 ? -1 : 0;
    if (turnDir !== 0 && Math.abs(appliedTurn) > 2.0 * dt) {
      if (a.coilDir === turnDir) a.coilTime = (a.coilTime || 0) + dt;
      else { a.coilDir = turnDir; a.coilTime = 0; }
    } else {
      a.coilTime = Math.max(0, (a.coilTime || 0) - dt * 2.5);
    }
    if (a.isBot && a.coilTime > 1.6) {
      a.targetAngle = a.angle;
      a.coilTime = 0;
    } else if (!a.isBot && a.coilTime > 2.4) {
      a.score = Math.max(100, a.score - 45 * dt);
      if (a.coilTime > 4.8) {
        eliminate(a, null, 'coil');
        continue;
      }
    }

    if (a.boosting && a.score > MIN_BOOST_SCORE) {
      a.score = Math.max(MIN_BOOST_SCORE, a.score - 22 * dt);
      a.boostDrop += dt;
      if (a.boostDrop >= 0.25 && a.path.length > 2) {
        a.boostDrop = 0;
        const t = a.path[a.path.length - 1];
        if (orbs.length < 400) spawnOrb(t.x, t.y, 5, a.tailColor);
      }
    } else { a.boosting = false; }

    const spd = a.boosting ? BOOST_SPEED : BASE_SPEED;
    a.x += Math.cos(a.angle) * spd * dt;
    a.y += Math.sin(a.angle) * spd * dt;

    const head = a.path[0];
    if (!head || Math.hypot(a.x - head.x, a.y - head.y) >= TRAIL_STEP) a.path.unshift({ x: a.x, y: a.y });
    const maxPts = Math.ceil((110 + Math.min(a.score, 3500) * 0.42) / TRAIL_STEP) + 2;
    if (a.path.length > maxPts) a.path.length = maxPts;

    if (Math.hypot(a.x, a.y) > ARENA_RADIUS - 14) { eliminate(a, null, 'wall'); continue; }

    for (let i = orbs.length - 1; i >= 0; i--) {
      const o = orbs[i];
      if (Math.hypot(a.x - o.x, a.y - o.y) < 24 + o.r) {
        a.score += o.value; a.peakScore = Math.max(a.peakScore, a.score);
        orbs.splice(i, 1);
        if (orbs.length < ORB_COUNT) spawnOrb();
      }
    }
  }

  for (let i = 0; i < active.length; i++) {
    const a = active[i];
    if (!a.alive || a.spawnShield > 0) continue;
    for (let j = i + 1; j < active.length; j++) {
      const b = active[j];
      if (!b.alive || b.spawnShield > 0) continue;
      if (Math.hypot(a.x - b.x, a.y - b.y) < 22) { eliminate(a, null, 'headon'); eliminate(b, null, 'headon'); break; }
    }
  }

  for (const runner of active) {
    if (!runner.alive || runner.spawnShield > 0) continue;
    for (const owner of active) {
      if (!owner.alive || owner === runner || owner.spawnShield > 0) continue;
      const endIdx = Math.max(2, owner.path.length - 2);
      for (let k = 2; k < endIdx; k++) {
        if (Math.hypot(runner.x - owner.path[k].x, runner.y - owner.path[k].y) < 18) {
          eliminate(runner, owner, 'tail'); break;
        }
      }
    }
  }

  for (let i = feed.length - 1; i >= 0; i--) {
    feed[i].life -= dt;
    if (feed[i].life <= 0) feed.splice(i, 1);
  }

  const snapArrows = active.filter(a => a.alive).map(a => ({
    id: a.id, name: a.name, x: Math.round(a.x), y: Math.round(a.y),
    angle: +a.angle.toFixed(2), score: Math.floor(a.score), kills: a.kills,
    boosting: a.boosting, headColor: a.headColor, tailColor: a.tailColor, fx: a.fx, line: a.line,
    spawnShield: a.spawnShield,
    path: a.path.map(p => [Math.round(p.x), Math.round(p.y)])
  }));

  const payload = { type: 'state', arrows: snapArrows, orbs, feed: feed.map(f => f.text) };
  for (const c of clients.values()) sendWs(c.socket, payload);
}, 40);

server.listen(PORT, '0.0.0.0', () => {
  console.log(`ArrowArena Multiplayer Server running on port ${PORT}`);
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const net of nets[name]) {
      if (net.family === 'IPv4' && !net.internal) {
        console.log(`  Open in Phone/PC Browser: http://${net.address}:${PORT}`);
        console.log(`  APK Server URL:           ws://${net.address}:${PORT}`);
      }
    }
  }
});
