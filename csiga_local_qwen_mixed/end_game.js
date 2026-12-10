(function(){'use strict';

var endFrame = 0, running = false;

function showEndGame(){
  var g = window._CSIGA;
  if (!g) { window._CSIGA = {}; g = window._CSIGA; }
  g.state = 'end';
  if (g.showScreen) g.showScreen('end');
  startPubSequence();
}

function startPubSequence(){
  var ec = document.getElementById('end-end-canvas');
  if (!ec) return;
  var ec2 = ec.getContext('2d');
  var w = ec.width, h = ec.height, f = 0;
  if (running) return; running = true; endFrame = 0;
  loop(ec, ec2, w, h);
}

function loop(ec,c,w,h){
  if (!running) return;
  c.clearRect(0,0,w,h); endFrame++;
  if (endFrame < 300) drawPubExterior(c,w,h,endFrame);
  else { var af = endFrame - 300; drawPubInterior(c,w,h,af); }
  requestAnimationFrame(function(){loop(ec,c,w,h)});
}

function drawPubExterior(c,w,h,f){
  c.fillStyle='#1a1a3e'; c.fillRect(0,0,w,h);
  c.fillStyle='#fff';
  for(var i=0;i<20;i++){
    c.beginPath(); c.arc((i*97+f*.1)%w,(i*53)%(h*.5),1.5,0,Math.PI*2); c.fill();
  }
  var pubX=w*.6;
  c.fillStyle='#5d4037'; c.fillRect(pubX,h*.25,w*.35,h*.6);
  c.fillStyle='#795548'; c.fillRect(pubX-20,h*.2,w*.39,h*.08);
  c.fillStyle='#ffcc00';
  c.font=Math.min(w,h)*.06+'px serif'; c.textAlign='center';
  c.fillText('🚐 TRABANT 🍺',pubX+w*.175,h*.18);
  c.fillStyle='#3e2723'; c.fillRect(pubX+w*.12,h*.5,w*.06,h*.35);
  var walkX=w*.1-(f/300)*pubX;
  var g = window._CSIGA;
  (g.CHARS||[]).forEach(function(ch,i){
    if(f>i*40){
      var cx=Math.max(pubX-walkX-i*28,h*.05);
      c.font=Math.min(w,h)*.1+'px serif'; c.textAlign='center';
      c.fillText(ch.emoji,cx+i*30,h*.65);
    }
  });
}

function drawPubInterior(c,w,h,f){
  c.fillStyle='#2d1f14'; c.fillRect(0,0,w,h);
  c.fillStyle='#3e2723';
  for(var i=0;i<8;i++) c.fillRect(i*w/8-h*.1,0,h*.5,h);
  c.fillStyle='#4e342e'; c.fillRect(0,h*.7,w,h*.3);
  c.fillStyle='#6d4c41'; c.fillRect(w*.3,h*.55,w*.4,h*.08);
  c.fillStyle='#5d4037'; c.fillRect(w*.35,h*.63,w*.02,h*.2);
  c.fillRect(w*.63,h*.63,w*.02,h*.2);
  c.fillStyle='#4caf50';
  for(var i=0;i<6;i++) c.fillRect(w*.35+i*w*.06,h*.48,12,25);
  c.fillStyle='#fff'; c.font=Math.min(w,h)*.02+'px sans-serif'; c.textAlign='center';
  c.fillText('JÄGER',w*.55,h*.45);
  var emojis=['🏙️','🌲','💪','🔧','🏔️','💻'];
  var g = window._CSIGA;
  (g.CHARS||[]).forEach(function(ch,i){
    if(f>i*30){
      c.font=Math.min(w,h)*.12+'px serif'; c.textAlign='center';
      c.fillText(emojis[i],w*.38+i*w*.08,h*.5);
    }
  });
  var wave=Math.sin(f*.03)*10;
  c.font=Math.min(w,h)*.08+'px serif';
  c.fillText('👩',w*.1+wave,h*.35+Math.sin(f*.02)*5);
  c.fillText('👩‍🦰',w*.9-wave,h*.32+Math.cos(f*.025)*5);
  if(f>60) c.fillText('🥂',w*.15+wave*2,h*.55);
  if(f>90) c.fillText('🍷',w*.8-wave*2,h*.5);
}

/* === BIND (lazy) === */
window._CSIGA = window._CSIGA || {};
window._CSIGA.showEndGame = showEndGame;

function stopPub(){running=false;}window._CSIGA.stopPub = stopPub;

})();
