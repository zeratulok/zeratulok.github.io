(function(){
'use strict';

var g = window._CSIGA || (window._CSIGA = {});

/* === PLAYER DRAWING === */
function drawPlayer(){
  if (!g.player || !g.ctx) return;
  var p = g.player, ctx = g.ctx;
  ctx.save();

  // Blinking when hit/invulnerable
  if (p.invuln > 0 && Math.floor(Date.now() / 100) % 4 < 2) {
    ctx.globalAlpha = 0.4;
  }

  // Shadow
  ctx.fillStyle='rgba(0,0,0,.2)';
  ctx.beginPath();
  ctx.ellipse(p.x + p.w/2, p.y+p.h*.8, p.w*.5, 6, 0, 0, Math.PI*2);
  ctx.fill();

  // Character Emoji
  ctx.font = Math.min(g.W,g.H)*.04 + 'px serif';
  ctx.textAlign='center';
  ctx.fillText(p.hitTimer > 0 ? '😵' : p.emoji, p.x + p.w/2, p.y + p.h*.6);

  // Health bar (visual indicator of hit state)
  var healthRatio = Math.max(0, 1 - p.hitTimer / 60);
  ctx.fillStyle='#f44336'; ctx.fillRect(p.x-15, p.y-p.h*.7, 30, 4);
  ctx.fillStyle='#4caf50'; ctx.fillRect(p.x-15, p.y-p.h*.7, 30*healthRatio, 4);

  ctx.restore();
}

/* === ENEMY DRAWING === */
function drawEnemies(){
  if (!g.ctx || !g.enemies) return;
  var ctx=g.ctx;
  g.enemies.forEach(function(en){
    if (!en.alive) return;
    var sx=en.x + en.w/2, sy=en.y;
    ctx.font=Math.min(g.W,g.H)*.035+'px serif';
    ctx.textAlign='center';
    ctx.fillText(en.emoji || '👤', sx, sy+en.h*.7);

    // Small health bar
    ctx.fillStyle='#e91e6344'; ctx.fillRect(sx-10, sy-en.h*.8, 20, 3);
  });
}

/* === PROJECTILE DRAWING === */
function drawProjectiles(){
  if (!g.ctx) return;
  var ctx=g.ctx;

  g.pProjectiles.forEach(function(p){
    ctx.font=Math.min(g.W,g.H)*.04+'px serif';
    ctx.textAlign='center';
    ctx.fillText(p.emoji, p.x + p.w/2, p.y);
  });

  g.eProjectiles.forEach(function(p){
    ctx.font=Math.min(g.W,g.H)*.035+'px serif';
    ctx.textAlign='center';
    ctx.fillText(p.emoji, p.x + p.w/2, p.y);
  });
}

/* === TARGET DRAWING === */
function drawTarget(){
  if (!g.ctx) return;
  var ctx=g.ctx;
  var L=g.LEVELS[g.charIdx];
  if(!L)return;

  var targets=[[L.shopX,L.shopW],[L.houseX,L.houseW],[L.flatX,L.flatW],
               [L.officeX,L.officeW],[L.garageX,L.garageW],[L.mainframeX,L.mainframeW]];
  var t=targets[g.charIdx];
  if(!t)return;

  var tx=t[0]+t[1]/2, ty=g.H*.45, tw=t[1];
  var pulse=Math.sin(Date.now()*.004)*.3+.7;

  ctx.save();
  ctx.globalAlpha=pulse;
  ctx.fillStyle='#ffcc00';
  ctx.beginPath();
  ctx.arc(tx,ty,tw/3,0,Math.PI*2);
  ctx.fill();

  // Pulsing glow ring
  var ringPulse = Math.sin(Date.now()*.006)*.2+.8;
  ctx.globalAlpha=ringPulse*0.4;
  ctx.strokeStyle='#ffcc00';
  ctx.lineWidth=3;
  ctx.beginPath();
  ctx.arc(tx,ty,tw/2+Math.sin(Date.now()*.005)*10,0,Math.PI*2);
  ctx.stroke();

  ctx.globalAlpha=1;
  // Label background
  ctx.fillStyle='rgba(0,0,0,0.7)';
  ctx.fillRect(tx - 55, ty + tw/3 + 8, 110, 28);
  ctx.strokeStyle='#ffcc00'; ctx.lineWidth=1;
  ctx.strokeRect(tx - 55, ty + tw/3 + 8, 110, 28);

  var emojis=['🏪','🏠','🏢','🏭','🚗','🖥️'];
  ctx.font=Math.min(g.W,g.H)*.15+'px serif';
  ctx.textAlign='center';
  ctx.fillStyle='#ffcc00';
  ctx.fillText(emojis[g.charIdx], tx, ty+tw/6);

  ctx.fillStyle='#ffffff';
  var labels=['CSIGA!','House!','Flat!','Office!','Garage!','Mainframe!'];
  ctx.font=Math.min(g.W,g.H)*.025+'px sans-serif';
  ctx.fillText(labels[g.charIdx], tx, ty-tw/3 - 8);
  ctx.restore();
}

/* === BACKGROUND DRAWING === */
function drawBackground(){
  if (!g.ctx) return;
  var camX = g.camX || 0;
  var camY = g.camY || 0;

  var L=g.LEVELS[g.charIdx];
  if(!L)return;

  // Sky/ground covering extra width to avoid voids during scroll
  g.ctx.fillStyle=L.bg; g.ctx.fillRect(0, 0, g.W, g.H);
  g.ctx.fillStyle=L.ground; g.ctx.fillRect(0, g.H*.75, g.W, g.H*.25 + 100);

  drawFarBg(L, camX);

  if(g.charIdx===4) drawMountainsBg(L, camX);
  if(g.charIdx===0) drawShopFront(L, camX);
  if(g.charIdx===1) drawForestTrees(L, camX);
  if(g.charIdx===2) drawFlatBlocks(L, camX);
  if(g.charIdx===3) drawFactoryMachines(L, camX);
  if(g.charIdx===5) drawServers(L, camX);
}

/* === DRAW WORLD ELEMENTS WITH PARALLAX TILING === */
function drawWorldElements(list, scale, yBase, drawFn, levelW) {
    var camX = g.camX || 0;
    if(!list || !g.ctx || list.length === 0) return;
    var ctx=g.ctx;
    // Use the provided levelW or fall back to current level width
    var lw = levelW || (g.LEVELS && g.LEVELS[g.charIdx] ? g.LEVELS[g.charIdx].worldW : 1400);

    for (var dup=0; dup<4; dup++) {
        list.forEach(function(el){
            var ex = el.x + (-(camX * scale)) + (dup * lw);
            // Culling: only draw if on screen or close to edges
            if(ex > -el.w*2 && ex < g.W + 50) {
                drawFn(ctx, ex, yBase, el);
            }
        });
    }
}

/* === FAR BACKGROUND (parallax buildings/mountains) === */
function drawFarBg(L, camX){
    // Always draw far background for ALL levels to avoid voids
    var ox = -(camX * 0.6);
    var ctx=g.ctx;

    if(L.buildings && L.buildings.length > 0) {
        var lw = L.worldW;
        for (var dup=0; dup<4; dup++) {
            L.buildings.forEach(function(b){
                var bx = b.x + ox + (dup * lw);
                if(bx > -b.w && bx < g.W + 50){
                    ctx.fillStyle=b.c || '#888';
                    ctx.fillRect(bx, g.H*0.35, b.w*0.6, b.h*0.5);
                }
            });
        }
    } else if(L.trees && L.trees.length > 0) {
        // Pali: far forest layer
        var ox2 = -(camX * 0.5);
        var lw2 = L.worldW;
        for (var dup2=0; dup2<2; dup2++) {
            L.trees.forEach(function(t){
                var tx = t.x + ox2 + (dup2 * lw2);
                if(tx > -60 && tx < g.W + 50){
                    ctx.fillStyle='#1a5c1a';
                    ctx.beginPath();
                    ctx.arc(tx, g.H*0.35-t.h*.3, 45, 0, Math.PI*2);
                    ctx.fill();
                }
            });
        }
    } else if(L.flats && L.flats.length > 0) {
        // Attis: far residential buildings
        var ox3 = -(camX * 0.5);
        var lw3 = L.worldW;
        for (var dup3=0; dup3<2; dup3++) {
            L.flats.forEach(function(f){
                var fx = f.x + ox3 + (dup3 * lw3);
                if(fx > -f.w && fx < g.W + 50){
                    ctx.fillStyle='#bdc3c7';
                    ctx.globalAlpha=0.4;
                    ctx.fillRect(fx, g.H*0.2, f.w*0.8, f.h*0.6);
                    ctx.globalAlpha=1;
                }
            });
        }
    } else if(L.machines && L.machines.length > 0) {
        // Gyurka: far factory structures
        var ox4 = -(camX * 0.5);
        var lw4 = L.worldW;
        for (var dup4=0; dup4<2; dup4++) {
            L.machines.forEach(function(m){
                var mx = m.x + ox4 + (dup4 * lw4);
                if(mx > -m.w && mx < g.W + 50){
                    ctx.fillStyle='#78909c';
                    ctx.globalAlpha=0.3;
                    ctx.fillRect(mx, g.H*0.25, m.w*0.5, m.h*0.4);
                    ctx.globalAlpha=1;
                }
            });
        }
    } else if(L.mountains && L.mountains.length > 0) {
        // Miki: mountains already drawn by drawMountainsBg at full scale (no dup needed)
    } else if(L.servers && L.servers.length > 0) {
        // Sanyi: far server racks
        var ox5 = -(camX * 0.6);
        var lw5 = L.worldW;
        for (var dup5=0; dup5<2; dup5++) {
            L.servers.forEach(function(s){
                var sx2 = s.x + ox5 + (dup5 * lw5);
                if(sx2 > -s.w && sx2 < g.W + 50){
                    ctx.fillStyle='#16213e';
                    ctx.globalAlpha=0.3;
                    ctx.fillRect(sx2, g.H*0.2, s.w*0.4, s.h*0.5);
                    ctx.globalAlpha=1;
                }
            });
        }
    }
}

/* === LEVEL-SPECIFIC FAR ELEMENTS === */
function drawShopFront(L, camX){
    var ox = -(camX * 1.0);
    var ctx=g.ctx,W=g.W,H=g.H;
    if(!g||!g.ctx) return;
    var ctx=g.ctx,W=g.W,H=g.H;

    // Duplicated shop front for seamless scroll
    var lw = L.worldW;
    for (var dup=0; dup<4; dup++) {
        var sx = L.shopX + ox + (dup * lw);
        if(sx > -L.shopW && sx < W + 50){
            ctx.fillStyle='#e74c3c';
            ctx.fillRect(sx, H*.55, L.shopW, 120);
            // Awning stripes
            for(var i=0; i<L.shopW; i+=15){
                ctx.fillStyle = i%30===0 ? '#f1c40f' : '#e74c3c';
                ctx.fillRect(sx+i, H*.55, 15, 8);
            }
            ctx.fillStyle='#f1c40f';
            ctx.font=Math.min(W,H)*.06+'px sans-serif';
            ctx.textAlign='center';
            ctx.fillText('SUPERMARKET',sx+L.shopW/2,H*.55-10);
        }
    }
}

function drawForestTrees(L, camX){
    var ox = -(camX * 0.8);
    var ctx=g.ctx,W=g.W,H=g.H;
    if(!g||!g.ctx) return;
    var ctx=g.ctx,W=g.W,H=g.H;

    drawWorldElements((L.trees||[]).map(function(t){return {x:t.x,w:20,h:t.h};}), 0.8, H*0.35, function(ctx,x,yBase, el){
        ctx.fillStyle='#2e7d32';
        ctx.fillRect(x-10, yBase-el.h, 20, el.h); // trunk
        ctx.fillStyle='#4caf50';
        ctx.beginPath(); ctx.arc(x, yBase-el.h, 35, 0, Math.PI*2); ctx.fill();
    }, L.worldW);
}

function drawFlatBlocks(L, camX){
    var ox = -(camX * 0.9);
    var ctx=g.ctx,W=g.W,H=g.H;
    if(!g||!g.ctx) return;
    var ctx=g.ctx,W=g.W,H=g.H;

    drawWorldElements(L.flats, 0.9, H*0.3, function(ctx,x,yBase, el){
        ctx.fillStyle='#95a5a6';
        ctx.fillRect(x,yBase,el.w*0.6, 280);

        // Windows
        ctx.fillStyle='#81d4fa';
        for(var wy=yBase+15; wy<yBase+270; wy+=30){
            for(var wx=x+10; wx<x+el.w*0.5; wx+=25)
                ctx.fillRect(wx,wy,12,15);
        }
    }, L.worldW);
}

function drawFactoryMachines(L, camX){
    var ox = -(camX * 0.7);
    var ctx=g.ctx,W=g.W,H=g.H;
    if(!g||!g.ctx) return;
    var ctx=g.ctx,W=g.W,H=g.H;

    drawWorldElements(L.machines, 0.7, H*0.35, function(ctx,x,yBase, el){
        ctx.fillStyle='#607d8b';
        ctx.fillRect(x,yBase,el.w*0.4, 180);
        ctx.fillStyle='#ff9800';
        ctx.fillRect(x+20,yBase+40,30,30);
    }, L.worldW);
}

function drawMountainsBg(L, camX){
    var ox = -(camX * 0.4);
    var ctx=g.ctx,W=g.W,H=g.H;
    if(!g||!g.ctx) return;
    var ctx=g.ctx,W=g.W,H=g.H;

    drawWorldElements((L.mountains||[]).map(function(m){return {x:m.x,w:m.w,h:m.h};}), 0.4, H, function(ctx,x,yBase, el){
        ctx.fillStyle='rgba(100,149,237,.3)';
        ctx.beginPath(); ctx.moveTo(x-H*0.3,yBase);
        ctx.lineTo(x+el.w/2+H*0.15,yBase-el.h*.6);
        ctx.lineTo(x+el.w+H*0.3,yBase);
        ctx.fill();
    }, L.worldW);
}

function drawServers(L, camX){
    var ox = -(camX * 1.0);
    if(!g||!g.ctx) return;
    var ctx=g.ctx,W=g.W,H=g.H;
    var yBase = H * 0.3;

    // Duplicated server racks for seamless scroll
    var lw = L.worldW;
    for (var dup=0; dup<4; dup++) {
        L.servers.forEach(function(el){
            var sx = el.x + ox + (dup * lw);
            if(sx > -el.w*2 && sx < g.W + 50){
                ctx.fillStyle='#1a1a2e';
                ctx.fillRect(sx, yBase, el.w*0.4, 160);

                // Blinking lights simulation
                var blink = Math.floor(Date.now()/500) % 2;
                ctx.fillStyle=blink ? '#ff4444' : '#00ff88';
                ctx.beginPath();
                ctx.arc(sx+el.w*0.2, yBase+10, 4, 0, Math.PI*2);
                ctx.fill();

                ctx.fillStyle=blink ? '#00ff88' : '#ff4444';
                ctx.beginPath();
                ctx.arc(sx+el.w*0.7, yBase+30, 3, 0, Math.PI*2);
                ctx.fill();
            }
        });
    }
}

/* === DRAW ALL FRAME (Explicitly defined) === */
function drawAllFrame(){
  if (!g.ctx) return;
  var camX = g.camX || 0;
  var camY = g.camY || 0;

  g.ctx.save();
  g.ctx.translate(-camX, -camY);
  drawBackground();
  drawTarget();
  drawPlayer();
  drawEnemies();
  drawProjectiles();
  g.ctx.restore();
}

/* === EXPORTS === */
window._CSIGA.drawBackground     = drawBackground;
window._CSIGA.drawTarget        = drawTarget;
window._CSIGA.drawPlayer        = drawPlayer;
window._CSIGA.drawEnemies       = drawEnemies;
window._CSIGA.drawProjectiles   = drawProjectiles;
window._CSIGA.drawAllFrame      = drawAllFrame;

/* === GLOBAL EXPORTS FOR ENGINE CALLS === */
window.drawBackground     = drawBackground;
window.drawTarget         = drawTarget;
window.drawPlayer         = drawPlayer;
window.drawEnemies        = drawEnemies;
window.drawProjectiles    = drawProjectiles;
window.drawAllFrame       = drawAllFrame;

})();
