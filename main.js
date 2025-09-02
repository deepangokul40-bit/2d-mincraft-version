/* main.js - simple 2D Minecraft-like demo */

// ---------- Config ----------
const TILE = 36; // tile size in pixels on canvas
const COLS = 50; // world width in tiles
const ROWS = 18; // world height in tiles
const GRAVITY = 1200; // px/s^2
const JUMP_V = -520; // px/s
const MOVE_SPEED = 180; // px/s

// ---------- Block definitions ----------
const Blocks = {
  air: {id:0, name: 'Air', passable:true},
  dirt: {id:1, name: 'Dirt', color:'#8B5A2B', breakTime: 0.25},
  grass: {id:2, name: 'Grass', color:'#4CAF50', breakTime: 0.32},
  stone: {id:3, name: 'Stone', color:'#7f8c8d', breakTime: 0.6},
  wood: {id:4, name: 'Wood', color:'#C17A3A', breakTime: 0.5}
};
const blockList = Object.keys(Blocks);

// Map id ↔ name helpers
function idOf(name){
  return Blocks[name] ? Blocks[name].id : 0;
}
function nameOfId(id){
  for (let k in Blocks) if (Blocks[k].id === id) return k;
  return 'air';
}

// ---------- Create world ----------
function makeEmptyWorld(cols, rows){
  const w = new Array(rows);
  for(let y=0;y<rows;y++){
    w[y] = new Array(cols).fill(idOf('air'));
  }
  return w;
}
function generateSimpleTerrain(cols, rows){
  const world = makeEmptyWorld(cols, rows);
  // simple height map
  const base = Math.floor(rows*0.55);
  for(let x=0;x<cols;x++){
    // small noise
    const h = base + Math.floor(3 * Math.sin(x*0.3) + Math.random()*2 - 1);
    for(let y=h;y<rows;y++){
      // deeper = stone, top layers = grass/dirt
      const depth = y - h;
      if(depth === 0) world[y][x] = idOf('grass');
      else if(depth < 3) world[y][x] = idOf('dirt');
      else world[y][x] = idOf('stone');
    }
  }
  // add a few floating wood blocks
  world[9][6] = idOf('wood');
  world[9][7] = idOf('wood');
  return world;
}

// ---------- Globals ----------
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const inventoryEl = document.getElementById('inventory');

let world = generateSimpleTerrain(COLS, ROWS);

let camera = {x:0, y:0, width: canvas.width, height: canvas.height};

// Player (pixel coordinates)
let player = {
  x: TILE*6, // px
  y: TILE*4,
  w: TILE*0.7,
  h: TILE*1.2,
  vx: 0,
  vy: 0,
  onGround:false,
  facing: 1
};

// Input
const keys = {};
window.addEventListener('keydown', e => keys[e.key.toLowerCase()] = true);
window.addEventListener('keyup', e => keys[e.key.toLowerCase()] = false);

// Inventory select
let selectedBlock = 'dirt';
inventoryEl.querySelectorAll('.slot').forEach(el=>{
  el.addEventListener('click', () => {
    inventoryEl.querySelectorAll('.slot').forEach(s=>s.classList.remove('selected'));
    el.classList.add('selected');
    selectedBlock = el.dataset.block;
  });
});

// Save/load/reset UI
document.getElementById('saveBtn').addEventListener('click', ()=>{
  localStorage.setItem('minecraft_lite_world', JSON.stringify(world));
  localStorage.setItem('minecraft_lite_player', JSON.stringify(player));
  alert('Saved!');
});
document.getElementById('loadBtn').addEventListener('click', ()=>{
  const w = localStorage.getItem('minecraft_lite_world');
  const p = localStorage.getItem('minecraft_lite_player');
  if(w) world = JSON.parse(w);
  if(p) player = JSON.parse(p);
});
document.getElementById('resetBtn').addEventListener('click', ()=>{
  world = generateSimpleTerrain(COLS, ROWS);
  player = {x: TILE*6, y: TILE*4, w: TILE*0.7, h: TILE*1.2, vx:0, vy:0, onGround:false, facing:1};
});

// convert mouse pixel -> tile coordinates (world)
function screenToWorld(mouseX, mouseY){
  // adjust for canvas size vs style size
  const rect = canvas.getBoundingClientRect();
  const scaleX = canvas.width / rect.width;
  const scaleY = canvas.height / rect.height;
  const x = (mouseX - rect.left) * scaleX;
  const y = (mouseY - rect.top) * scaleY;
  // convert to world tile coords
  const worldX = Math.floor((x + camera.x) / TILE);
  const worldY = Math.floor((y + camera.y) / TILE);
  return {x: worldX, y: worldY};
}

// Mouse interactions: left-click mine, right-click place
canvas.addEventListener('contextmenu', e => e.preventDefault());
canvas.addEventListener('mousedown', e => {
  const pos = screenToWorld(e.clientX, e.clientY);
  if(pos.x < 0 || pos.x >= COLS || pos.y < 0 || pos.y >= ROWS) return;
  if(e.button === 0){
    // left = mine -> set to air
    world[pos.y][pos.x] = idOf('air');
  } else if(e.button === 2){
    // right = place selected block if target empty
    if(world[pos.y][pos.x] === idOf('air')){
      world[pos.y][pos.x] = idOf(selectedBlock);
    }
  }
});

// Basic collision helpers (tile-based)
function tileAt(px, py){
  const tx = Math.floor(px / TILE);
  const ty = Math.floor(py / TILE);
  if(tx < 0 || tx >= COLS || ty < 0 || ty >= ROWS) return idOf('air');
  return world[ty][tx];
}
function isSolidTileId(id){
  const name = nameOfId(id);
  return name !== 'air';
}
function isSolidAtPoint(px, py){
  return isSolidTileId(tileAt(px, py));
}

// Physics & update
let lastTime = null;
function update(ts){
  if(!lastTime) lastTime = ts;
  const dt = Math.min((ts - lastTime) / 1000, 0.033); // clamp dt
  lastTime = ts;

  // Input -> player vx
  let move = 0;
  if(keys['arrowleft'] || keys['a']) move -= 1;
  if(keys['arrowright'] || keys['d']) move += 1;
  player.vx = move * MOVE_SPEED;
  if(move !== 0) player.facing = move > 0 ? 1 : -1;

  // Jump
  if((keys[' '] || keys['space']) && player.onGround){
    player.vy = JUMP_V;
    player.onGround = false;
  }

  // apply gravity
  player.vy += GRAVITY * dt;

  // Integrate tentative position
  let nx = player.x + player.vx * dt;
  let ny = player.y + player.vy * dt;

  // AABB collision resolution with world tiles (simple)
  // Horizontal
  const left = nx;
  const right = nx + player.w;
  const top = player.y;
  const bottom = player.y + player.h;
  // check horizontal collisions
  if(player.vx > 0){
    // check points at right edge
    if(isSolidAtPoint(right, top + 2) || isSolidAtPoint(right, bottom - 2)){
      // collide, snap to tile boundary
      const tx = Math.floor((right) / TILE);
      nx = tx * TILE - player.w - 0.001;
      player.vx = 0;
    }
  } else if(player.vx < 0){
    if(isSolidAtPoint(left, top + 2) || isSolidAtPoint(left, bottom - 2)){
      const tx = Math.floor(left / TILE);
      nx = (tx + 1) * TILE + 0.001;
      player.vx = 0;
    }
  }

  // Vertical collisions
  const left2 = nx + 2;
  const right2 = nx + player.w - 2;
  const top2 = ny;
  const bottom2 = ny + player.h;

  // moving down
  if(player.vy > 0){
    if(isSolidAtPoint(left2, bottom2) || isSolidAtPoint(right2, bottom2)){
      const ty = Math.floor(bottom2 / TILE);
      ny = ty * TILE - player.h - 0.001;
      player.vy = 0;
      player.onGround = true;
    } else {
      player.onGround = false;
    }
  } else if(player.vy < 0){
    if(isSolidAtPoint(left2, top2) || isSolidAtPoint(right2, top2)){
      const ty = Math.floor(top2 / TILE);
      ny = (ty + 1) * TILE + 0.001;
      player.vy = 0;
    }
  }

  // commit
  player.x = nx;
  player.y = ny;

  // camera: center on player but clamp to world bounds
  const screenW = canvas.width;
  const screenH = canvas.height;
  camera.x = Math.floor(player.x + player.w/2 - screenW/2);
  camera.y = Math.floor(player.y + player.h/2 - screenH/2);
  camera.x = Math.max(0, Math.min(camera.x, COLS * TILE - screenW));
  camera.y = Math.max(0, Math.min(camera.y, ROWS * TILE - screenH));

  // render
  render();

  requestAnimationFrame(update);
}

// Rendering function
function render(){
  // scale canvas for device pixel ratio
  const dpr = window.devicePixelRatio || 1;
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  if(canvas.width !== Math.floor(width * dpr) || canvas.height !== Math.floor(height * dpr)){
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
  }
  ctx.setTransform(dpr,0,0,dpr,0,0);
  ctx.clearRect(0,0,canvas.width,canvas.height);

  // draw tiles that intersect camera
  const startX = Math.floor(camera.x / TILE);
  const startY = Math.floor(camera.y / TILE);
  const endX = Math.ceil((camera.x + canvas.width) / TILE);
  const endY = Math.ceil((camera.y + canvas.height) / TILE);

  for(let y = startY; y < endY; y++){
    for(let x = startX; x < endX; x++){
      if(x < 0 || x >= COLS || y < 0 || y >= ROWS) continue;
      const id = world[y][x];
      const name = nameOfId(id);
      const sx = x * TILE - camera.x;
      const sy = y * TILE - camera.y;
      if(name === 'air'){
        // optionally draw faint grid
        ctx.fillStyle = 'rgba(255,255,255,0.0)';
        ctx.fillRect(sx, sy, TILE, TILE);
      } else {
        ctx.fillStyle = Blocks[name].color || '#999';
        ctx.fillRect(sx + 1, sy + 1, TILE - 2, TILE - 2);
        // simple shading
        ctx.fillStyle = 'rgba(0,0,0,0.08)';
        ctx.fillRect(sx + 1, sy + TILE - 8, TILE - 2, 6);
      }
    }
  }

  // draw player
  ctx.fillStyle = '#ffde59';
  const px = player.x - camera.x;
  const py = player.y - camera.y;
  ctx.fillRect(px, py, player.w, player.h);
  // face indicator
  ctx.fillStyle = '#333';
  const eyeX = px + (player.facing > 0 ? player.w - 6 : 4);
  ctx.fillRect(eyeX, py + 6, 4, 4);

  // HUD: highlight block under mouse
  // (we track last mouse from event)
  if(lastMouse){
    const tilePos = screenToWorld(lastMouse.x, lastMouse.y);
    if(tilePos.x >= 0 && tilePos.x < COLS && tilePos.y >= 0 && tilePos.y < ROWS){
      const sx = tilePos.x * TILE - camera.x;
      const sy = tilePos.y * TILE - camera.y;
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.lineWidth = 2;
      ctx.strokeRect(sx+1, sy+1, TILE-2, TILE-2);
    }
  }
}

// track mouse
let lastMouse = null;
canvas.addEventListener('mousemove', e => {
  lastMouse = {x: e.clientX, y: e.clientY};
});

// handle window resize to maintain aspect
function fitCanvas(){
  // Keep canvas aspect ratio roughly rows:cols * TILE; but we use CSS to size
  const containerWidth = canvas.parentElement.clientWidth;
  canvas.style.width = containerWidth + 'px';
  canvas.style.height = (containerWidth * (ROWS * TILE) / (COLS * TILE) * 0.78) + 'px';
}
window.addEventListener('resize', fitCanvas);
fitCanvas();

// start loop
requestAnimationFrame(update);
