(() => {
  'use strict';
  const CFG = window.NEXORA_CONFIG || {};
  const $ = (id) => document.getElementById(id);
  const canvas = $('gameCanvas');
  const ctx = canvas.getContext('2d', { alpha: false });
  const mini = $('miniMap');
  const mctx = mini.getContext('2d');
  const WORLD = { w: 1900, h: 1320 };
  const weapons = [
    { id:'rifle', name:'STRIKE-5', mode:'OTOMATİK', asset:'weapon_rifle', damage:18, rate:115, speed:820, spread:0.045, mag:30, reserve:150, reload:1.45, range:760 },
    { id:'marksman', name:'VANTAGE DMR', mode:'TEK ATIŞ', asset:'weapon_marksman', damage:48, rate:430, speed:1050, spread:0.008, mag:12, reserve:72, reload:1.8, range:1100 },
    { id:'shotgun', name:'BREACH-12', mode:'7 SAÇMA', asset:'weapon_shotgun', damage:11, rate:620, speed:650, spread:0.28, mag:7, reserve:49, reload:2.0, range:360, pellets:7 },
    { id:'lmg', name:'TITAN LMG', mode:'AĞIR OTOMATİK', asset:'weapon_lmg', damage:14, rate:78, speed:760, spread:0.075, mag:80, reserve:240, reload:2.4, range:700 },
    { id:'pistol', name:'SIDEKICK 9', mode:'YARI OTOMATİK', asset:'weapon_pistol', damage:24, rate:250, speed:780, spread:0.025, mag:15, reserve:90, reload:1.05, range:650 }
  ];
  const cars = {
    spectre:{ name:'SPECTRE X', asset:'car_spectre', max:390, accel:560, turn:2.85, grip:2.5, boost:1.55 },
    gt:{ name:'AERO GT', asset:'car_gt', max:430, accel:590, turn:2.55, grip:2.25, boost:1.62 },
    muscle:{ name:'VANDAL R', asset:'car_muscle', max:365, accel:650, turn:2.2, grip:1.65, boost:1.72 },
    rally:{ name:'RALLY-X', asset:'car_rally', max:350, accel:610, turn:3.2, grip:2.9, boost:1.48 }
  };
  const images = {};
  Object.entries(CFG.assets || {}).forEach(([k, src]) => { const im = new Image(); im.src = src; images[k] = im; });
  const playerId = CFG.userId || ('guest-' + Math.random().toString(36).slice(2));
  const playerName = String(CFG.username || 'PILOT').slice(0,20);
  const carId = cars[CFG.carId] ? CFG.carId : 'spectre';
  let weaponIndex = Math.max(0, weapons.findIndex(w => w.id === CFG.weaponId));
  let weapon = weapons[weaponIndex];
  const onlineWanted = !!CFG.online;
  const remotePlayers = new Map();
  const remoteBullets = [];
  const bullets = [];
  const particles = [];
  const pickups = [
    {x:330,y:300,type:'ammo',asset:'item_ammo',taken:false},{x:1540,y:320,type:'armor',asset:'item_armor',taken:false},
    {x:340,y:1030,type:'med',asset:'item_medkit',taken:false},{x:1535,y:1010,type:'ammo',asset:'item_ammo',taken:false},
    {x:950,y:270,type:'armor',asset:'item_armor',taken:false}
  ];
  const buildings = [
    {x:90,y:95,w:300,h:170,c:'#26333a'},{x:1510,y:90,w:300,h:190,c:'#252f38'},
    {x:100,y:1050,w:310,h:175,c:'#26323a'},{x:1490,y:1050,w:320,h:180,c:'#29333b'},
    {x:760,y:70,w:360,h:125,c:'#26343b'},{x:760,y:1125,w:360,h:125,c:'#26343b'},
    {x:90,y:520,w:120,h:280,c:'#25333a'},{x:1690,y:520,w:120,h:280,c:'#25333a'}
  ];
  const obstacles = [
    {x:465,y:390,w:95,h:42},{x:615,y:375,w:125,h:46},{x:1180,y:390,w:115,h:45},{x:1360,y:390,w:90,h:44},
    {x:465,y:870,w:90,h:44},{x:620,y:875,w:120,h:42},{x:1185,y:870,w:110,h:45},{x:1350,y:870,w:100,h:44},
    {x:880,y:430,w:145,h:38},{x:880,y:850,w:145,h:38}
  ];
  const player = { id:playerId, name:playerName, x:950, y:660, angle:-Math.PI/2, aim:-Math.PI/2, vx:0, vy:0, health:100, armor:50, vehicle:true, carId, weaponId:weapon.id, ammo:weapon.mag, reserve:weapon.reserve, score:0, nextShot:0, reload:0, boost:100, deadUntil:0, color:'#49e4d1' };
  const bots = [];
  for (let i=0;i<6;i++) {
    const a=(i/6)*Math.PI*2, r=420+(i%2)*110;
    bots.push({id:'bot-'+i,name:['RAVEN','KILO','MANTIS','ECHO','VIPER','GHOST'][i],x:950+Math.cos(a)*r,y:660+Math.sin(a)*r,angle:a+Math.PI/2,vx:0,vy:0,health:100,vehicle:i<3,carId:['muscle','rally','gt'][i%3],weapon:'rifle',cool:0,roam:0,respawn:0,dead:false,color:['#ff9b62','#dd6377','#e1b85a','#89a5e5','#bb85d6','#82b8aa'][i]});
  }
  let camera={x:0,y:0}, view={w:900,h:560,dpr:1};
  let last=performance.now(), elapsed=0, lastNet=0, lastHud=0, lastPresence=0, lastToast=0, lastChat=0, lastShot=0;
  let fps=60, fpsTime=0, fpsFrames=0;
  let onlineReady=false, sb=null, channel=null, onlineStatus='BOT ARENASI';
  let moveJoy={x:0,y:0}, aimJoy={x:0,y:0}, mouse={x:0,y:0,down:false,valid:false}, fireHeld=false, boostHeld=false;
  const keys=Object.create(null);
  let toastUntil=0, reloadEnd=0, lastPlayerHit=0;
  const room = String(CFG.room || 'NEON-01').toUpperCase().replace(/[^A-Z0-9_-]/g,'').slice(0,18) || 'NEON-01';
  $('playerName').textContent=playerName.toUpperCase(); $('playerInitial').textContent=playerName.charAt(0).toUpperCase();
  $('rosterSelf').textContent=playerName.toUpperCase(); $('roomLabel').textContent=room; $('carLabel').textContent=cars[carId].name;
  $('weaponName').textContent=weapon.name; $('loadoutWeapon').textContent=weapon.name; $('loadoutMode').textContent=onlineWanted?'ÇEVRİM İÇİ':'BOT ARENASI';
  $('modeLabel').textContent=onlineWanted?'ÇEVRİM İÇİ ARENA':'BOT ARENASI';
  $('weaponIcon').src=(CFG.assets||{})[weapon.asset]||'';
  if (onlineWanted) { $('networkText').textContent='SUPABASE REALTIME BAĞLANTISI HAZIRLANIYOR'; $('roomNote').textContent='Aynı oda kodunu kullanan oyuncularla eşleşiyorsun.'; }
  else { $('networkText').textContent='YEREL BOT OTURUMU'; $('roomNote').textContent='Botlar devriyede. Hazır olduğunda çatışmaya gir.'; }

  function resize(){
    const r=canvas.getBoundingClientRect(); if(!r.width||!r.height)return;
    view.w=r.width; view.h=r.height; view.dpr=Math.min(window.devicePixelRatio||1,2);
    canvas.width=Math.round(r.width*view.dpr); canvas.height=Math.round(r.height*view.dpr);
    ctx.setTransform(view.dpr,0,0,view.dpr,0,0);
  }
  new ResizeObserver(resize).observe(canvas); resize();
  function rand(min,max){return min+Math.random()*(max-min)}
  function clamp(v,a,b){return Math.max(a,Math.min(b,v))}
  function wrap(a){while(a>Math.PI)a-=Math.PI*2;while(a<-Math.PI)a+=Math.PI*2;return a}
  function dist(a,b){return Math.hypot(a.x-b.x,a.y-b.y)}
  function toast(msg){$('toast').textContent=msg;$('toast').classList.add('show');toastUntil=performance.now()+1700;}
  function addChat(name,msg,system=false){
    const line=document.createElement('div');line.className='chat-line'+(system?' system-line':'');
    const stamp=document.createElement('span');stamp.className='chat-time';stamp.textContent=new Date().toLocaleTimeString('tr-TR',{hour:'2-digit',minute:'2-digit'});
    const who=document.createElement('b');who.textContent=system?'SİSTEM':String(name||'PILOT').slice(0,20).toUpperCase();
    const text=document.createElement('span');text.textContent=' '+String(msg).slice(0,240);
    line.append(stamp,who,text);$('chatLog').appendChild(line);
    while($('chatLog').children.length>70)$('chatLog').firstChild.remove();
    $('chatLog').scrollTop=$('chatLog').scrollHeight;
  }
  function sendChat(message){
    const msg=String(message||'').trim().slice(0,240);if(!msg)return;
    const now=Date.now();if(now-lastChat<850){toast('ÇOK HIZLI MESAJ GÖNDERİYORSUN');return;}lastChat=now;
    if(msg.startsWith('/')){
      const [cmd,...rest]=msg.toLowerCase().split(' ');
      if(cmd==='/help'){addChat('SİSTEM','Komutlar: /help, /who, /clear. Sohbet herkese açıktır.',true);return;}
      if(cmd==='/clear'){$('chatLog').innerHTML='';addChat('SİSTEM','Sohbet ekranı temizlendi.',true);return;}
      if(cmd==='/who'){const names=[playerName,...Array.from(remotePlayers.values()).map(p=>p.name)];addChat('SİSTEM','Odada: '+names.join(', '),true);return;}
      addChat('SİSTEM','Bilinmeyen komut. /help yaz.',true);return;
    }
    addChat(playerName,msg,false);
    if(onlineReady&&channel){channel.send({type:'broadcast',event:'chat',payload:{id:playerId,name:playerName,text:msg,ts:Date.now()}}).catch(()=>{});}
    else addChat('ARENA BOTU','Yerel antrenman modu açık. Gerçek sohbet için çevrim içi odaya bağlan.',true);
  }
  $('chatForm').addEventListener('submit',e=>{e.preventDefault();sendChat($('chatInput').value);$('chatInput').value='';});

  function updateWeapon(index){weaponIndex=(index+weapons.length)%weapons.length;weapon=weapons[weaponIndex];player.weaponId=weapon.id;player.ammo=Math.min(player.ammo,weapon.mag);player.reserve=Math.max(player.reserve,weapon.reserve);$('weaponName').textContent=weapon.name;$('loadoutWeapon').textContent=weapon.name;$('weaponMode').textContent=weapon.mode;$('weaponIcon').src=(CFG.assets||{})[weapon.asset]||'';toast(weapon.name+' SEÇİLDİ');}
  function reload(){if(player.reload>0||player.ammo>=weapon.mag||player.reserve<=0)return;const take=Math.min(weapon.mag-player.ammo,player.reserve);player.reload=weapon.reload;reloadEnd=performance.now()+weapon.reload*1000;player._reloadTake=take;toast('ŞARJÖR DEĞİŞİYOR');}
  function toggleVehicle(){
    if(player.vehicle){player.vehicle=false;player.x+=Math.cos(player.angle+Math.PI/2)*46;player.y+=Math.sin(player.angle+Math.PI/2)*46;player.vx*=.2;player.vy*=.2;toast('ARAÇTAN İNDİN');}
    else {let near=null,nd=85;for(const b of bots){if(!b.dead&&b.vehicle){const d=dist(player,b);if(d<nd){near=b;nd=d;}}}player.vehicle=true;player.vx=player.vy=0;toast(near?'ARAÇ KONTROLÜ ALINDI':'SÜRÜŞ MODU AKTİF');}
  }
  function aimWorld(){
    if(aimJoy.x||aimJoy.y){player.aim=Math.atan2(aimJoy.y,aimJoy.x);return;}
    if(mouse.valid){const wx=mouse.x+camera.x,wy=mouse.y+camera.y;player.aim=Math.atan2(wy-player.y,wx-player.x);}
  }
  function spawnBullet(x,y,angle,owner,damage,speed,life=1.1,color='#ffe0a2'){
    bullets.push({x,y,vx:Math.cos(angle)*speed,vy:Math.sin(angle)*speed,owner,damage,life,color});
  }
  function fire(){
    const now=performance.now();if(now<player.nextShot||player.deadUntil>now||player.reload>0)return;
    if(player.ammo<=0){reload();return;}
    player.nextShot=now+weapon.rate;player.ammo--;
    const base=player.vehicle?player.aim:player.aim;
    const ox=player.x+Math.cos(base)*26,oy=player.y+Math.sin(base)*26;
    const count=weapon.pellets||1;
    for(let i=0;i<count;i++){
      const a=base+rand(-weapon.spread,weapon.spread);spawnBullet(ox,oy,a,'player',weapon.damage,weapon.speed,weapon.range/weapon.speed,'#ffdd9b');
    }
    particles.push({x:ox,y:oy,life:.09,max:.09,type:'flash',angle:base});
    if(onlineReady&&channel){channel.send({type:'broadcast',event:'shot',payload:{id:playerId,x:ox,y:oy,angle:base,weapon:weapon.id,damage:weapon.damage,speed:weapon.speed,spread:weapon.spread,pellets:count,ts:Date.now()}}).catch(()=>{});}
  }
  function isBlocked(x,y,r=15){
    if(x<45+r||y<45+r||x>WORLD.w-45-r||y>WORLD.h-45-r)return true;
    for(const o of obstacles){if(x+r>o.x&&x-r<o.x+o.w&&y+r>o.y&&y-r<o.y+o.h)return true;}
    for(const b of buildings){if(x+r>b.x&&x-r<b.x+b.w&&y+r>b.y&&y-r<b.y+b.h)return true;}
    return false;
  }
  function updatePlayer(dt,now){
    aimWorld();
    if(player.deadUntil>now){if(now>player.deadUntil){player.health=100;player.armor=40;player.x=950+rand(-80,80);player.y=660+rand(-80,80);player.deadUntil=0;toast('YENİDEN SAHADASIN');}return;}
    if(player.reload>0&&now>=reloadEnd){player.ammo+=player._reloadTake||0;player.reserve-=player._reloadTake||0;player.reload=0;player._reloadTake=0;}
    if(player.vehicle){
      const car=cars[player.carId];const throttle=(keys.KeyW||keys.ArrowUp?1:0)-(keys.KeyS||keys.ArrowDown?1:0)-moveJoy.y;
      const steer=(keys.KeyD||keys.ArrowRight?1:0)-(keys.KeyA||keys.ArrowLeft?1:0)+moveJoy.x;
      const sp=Math.hypot(player.vx,player.vy);const boost=(keys.ShiftLeft||keys.ShiftRight||boostHeld)&&player.boost>0&&throttle>0;
      const max=car.max*(boost?car.boost:1);if(boost)player.boost=Math.max(0,player.boost-28*dt);else player.boost=Math.min(100,player.boost+13*dt);
      player.angle=wrap(player.angle+steer*car.turn*(.36+Math.min(sp/150,1))*dt*Math.sign(Math.abs(sp)>5?Math.sign(player.vx*Math.cos(player.angle)+player.vy*Math.sin(player.angle)):1));
      player.vx+=Math.cos(player.angle)*throttle*car.accel*dt;player.vy+=Math.sin(player.angle)*throttle*car.accel*dt;
      const forward=player.vx*Math.cos(player.angle)+player.vy*Math.sin(player.angle);const sideX=player.vx-forward*Math.cos(player.angle),sideY=player.vy-forward*Math.sin(player.angle);
      player.vx=forward*Math.cos(player.angle)+sideX*Math.exp(-car.grip*dt);player.vy=forward*Math.sin(player.angle)+sideY*Math.exp(-car.grip*dt);
      const cur=Math.hypot(player.vx,player.vy);if(cur>max){player.vx*=max/cur;player.vy*=max/cur;}
      player.vx*=Math.exp(-.24*dt);player.vy*=Math.exp(-.24*dt);
    }else{
      let mx=(keys.KeyD||keys.ArrowRight?1:0)-(keys.KeyA||keys.ArrowLeft?1:0)+moveJoy.x;
      let my=(keys.KeyS||keys.ArrowDown?1:0)-(keys.KeyW||keys.ArrowUp?1:0)+moveJoy.y;
      const m=Math.hypot(mx,my)||1;mx/=m;my/=m;const speed=220*(keys.ShiftLeft||keys.ShiftRight?1.16:1);
      player.vx=mx*speed;player.vy=my*speed;
    }
    const nx=player.x+player.vx*dt,ny=player.y+player.vy*dt;
    if(!isBlocked(nx,player.y,player.vehicle?25:12))player.x=nx;else player.vx*=-.26;
    if(!isBlocked(player.x,ny,player.vehicle?25:12))player.y=ny;else player.vy*=-.26;
    if(mouse.down||fireHeld||keys.Space)fire();
    for(const p of pickups){if(p.taken)continue;if(Math.hypot(p.x-player.x,p.y-player.y)<40){p.taken=true;if(p.type==='ammo'){player.reserve=Math.min(weapon.reserve*2,player.reserve+weapon.mag);toast('MÜHİMMAT TOPLANDI');}else if(p.type==='armor'){player.armor=Math.min(100,player.armor+30);toast('ZIRH +30');}else{player.health=Math.min(100,player.health+35);toast('SAĞLIK +35');}}}
  }
  function updateBots(dt,now){
    for(const b of bots){
      if(b.dead){if(now>b.respawn){b.dead=false;b.health=100;b.x=rand(250,1650);b.y=rand(250,1080);b.vx=b.vy=0;}continue;}
      b.cool=Math.max(0,b.cool-dt);const d=Math.hypot(player.x-b.x,player.y-b.y);const target=Math.atan2(player.y-b.y,player.x-b.x);
      if(d<780){b.angle=wrap(b.angle+clamp(wrap(target-b.angle),-1.9*dt,1.9*dt));if(b.vehicle){const speed=d<170?70:155;b.vx+=Math.cos(b.angle)*speed*1.8*dt;b.vy+=Math.sin(b.angle)*speed*1.8*dt;const s=Math.hypot(b.vx,b.vy);if(s>180){b.vx*=180/s;b.vy*=180/s;}b.vx*=Math.exp(-.9*dt);b.vy*=Math.exp(-.9*dt);}
        else{b.vx=Math.cos(b.angle)*95;b.vy=Math.sin(b.angle)*95;}
        if(d<570&&b.cool<=0&&player.deadUntil===0){b.cool=b.vehicle?1.25:1.05;const spread=rand(-.09,.09);spawnBullet(b.x,b.y,target+spread,b.id, b.vehicle?10:8, b.vehicle?550:500,1.15,'#ff777d');}
      }else{b.roam-=dt;if(b.roam<=0){b.roam=rand(1.5,3.5);b.angle+=rand(-1.7,1.7);}b.vx=Math.cos(b.angle)*(b.vehicle?75:45);b.vy=Math.sin(b.angle)*(b.vehicle?75:45);}
      const nx=b.x+b.vx*dt,ny=b.y+b.vy*dt;if(!isBlocked(nx,b.y,b.vehicle?22:10))b.x=nx;else b.angle+=Math.PI*.7;if(!isBlocked(b.x,ny,b.vehicle?22:10))b.y=ny;else b.angle+=Math.PI*.6;
    }
  }
  function updateBullets(dt,now){
    for(let i=bullets.length-1;i>=0;i--){const q=bullets[i];q.x+=q.vx*dt;q.y+=q.vy*dt;q.life-=dt;let remove=q.life<=0||isBlocked(q.x,q.y,3);
      if(!remove&&q.owner==='player'){
        for(const b of bots){if(b.dead)continue;const r=b.vehicle?27:15;if(Math.hypot(q.x-b.x,q.y-b.y)<r){b.health-=q.damage;remove=true;particles.push({x:q.x,y:q.y,life:.23,max:.23,type:'spark'});if(b.health<=0){b.dead=true;b.respawn=now+3500;player.score++;$('killCount').textContent=String(player.score).padStart(2,'0');if(Math.random()<.65)pickups.push({x:b.x,y:b.y,type:'ammo',asset:'item_ammo',taken:false});toast(b.name+' ELENDİ');}break;}}
      }else if(!remove&&q.owner!=='player'&&q.owner!=='remote'){
        if(player.deadUntil===0&&Math.hypot(q.x-player.x,q.y-player.y)<(player.vehicle?24:13)){const absorbed=Math.min(player.armor,q.damage*.55);player.armor-=absorbed;player.health-=q.damage-absorbed;remove=true;lastPlayerHit=now;if(player.health<=0){player.health=0;player.deadUntil=now+2800;toast('SAHADAN DÜŞTÜN · YENİDEN DOĞUŞ');}}
      }else if(!remove&&q.owner==='remote'){
        if(player.deadUntil===0&&Math.hypot(q.x-player.x,q.y-player.y)<(player.vehicle?24:13)){const absorbed=Math.min(player.armor,q.damage*.55);player.armor-=absorbed;player.health-=q.damage-absorbed;remove=true;lastPlayerHit=now;if(player.health<=0){player.health=0;player.deadUntil=now+2800;toast('RAKİP OYUNCU TARAFINDAN ELENDİN');}}
      }
      if(remove)bullets.splice(i,1);
    }
    for(let i=particles.length-1;i>=0;i--){particles[i].life-=dt;if(particles[i].life<=0)particles.splice(i,1);}
  }
  function drawGround(){
    ctx.fillStyle='#202a30';ctx.fillRect(0,0,WORLD.w,WORLD.h);
    // Concrete yard sections and painted road grid.
    ctx.fillStyle='#30393d';ctx.fillRect(40,40,WORLD.w-80,WORLD.h-80);
    ctx.fillStyle='#202a30';ctx.fillRect(420,220,1060,880);ctx.fillRect(220,455,1460,410);
    ctx.fillStyle='#253238';ctx.fillRect(40,580,WORLD.w-80,160);
    ctx.strokeStyle='#526169';ctx.lineWidth=3;ctx.setLineDash([30,28]);ctx.beginPath();ctx.moveTo(250,660);ctx.lineTo(1650,660);ctx.moveTo(950,250);ctx.lineTo(950,1070);ctx.stroke();ctx.setLineDash([]);
    ctx.strokeStyle='#a58e5d';ctx.lineWidth=2;for(let x=450;x<1470;x+=125){ctx.beginPath();ctx.moveTo(x,240);ctx.lineTo(x,445);ctx.moveTo(x,875);ctx.lineTo(x,1080);ctx.stroke();}
    // Subtle asphalt grid.
    ctx.strokeStyle='#ffffff07';ctx.lineWidth=1;for(let x=0;x<WORLD.w;x+=90){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,WORLD.h);ctx.stroke();}for(let y=0;y<WORLD.h;y+=90){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(WORLD.w,y);ctx.stroke();}
    // Warehouse blocks.
    for(const b of buildings){ctx.fillStyle='#121b20';ctx.fillRect(b.x+8,b.y+10,b.w,b.h);ctx.fillStyle=b.c;ctx.fillRect(b.x,b.y,b.w,b.h);ctx.strokeStyle='#63747a';ctx.lineWidth=3;ctx.strokeRect(b.x+2,b.y+2,b.w-4,b.h-4);ctx.fillStyle='#38474c';for(let xx=b.x+22;xx<b.x+b.w-15;xx+=48){ctx.fillRect(xx,b.y+18,24,8);ctx.fillRect(xx,b.y+b.h-26,24,8);}ctx.fillStyle='#11191d';ctx.fillRect(b.x+b.w*.35,b.y+b.h*.32,b.w*.3,b.h*.36);}
    // Barriers and crates.
    for(const o of obstacles){ctx.fillStyle='#11191e';ctx.fillRect(o.x+4,o.y+6,o.w,o.h);ctx.fillStyle='#7e6c4d';ctx.fillRect(o.x,o.y,o.w,o.h);ctx.fillStyle='#d3ad63';ctx.fillRect(o.x+4,o.y+5,o.w-8,5);ctx.strokeStyle='#252d31';ctx.strokeRect(o.x,o.y,o.w,o.h);}
    // Hazard paint.
    ctx.save();ctx.translate(220,470);ctx.fillStyle='#e3b94b';for(let i=0;i<8;i++){ctx.save();ctx.translate(i*19,0);ctx.transform(1,0,-.5,1,0,0);ctx.fillRect(0,0,8,18);ctx.restore();}ctx.restore();
    // Yard lights.
    for(const p of [[470,300],[1430,300],[470,1010],[1430,1010]]){const g=ctx.createRadialGradient(p[0],p[1],2,p[0],p[1],125);g.addColorStop(0,'#d8cf9b0c');g.addColorStop(1,'#d8cf9b00');ctx.fillStyle=g;ctx.beginPath();ctx.arc(p[0],p[1],125,0,Math.PI*2);ctx.fill();}
  }
  function drawSprite(key,x,y,w,h,angle=0){const im=images[key];if(!im||!im.complete||!im.naturalWidth)return;ctx.save();ctx.translate(x,y);ctx.rotate(angle);ctx.drawImage(im,-w/2,-h/2,w,h);ctx.restore();}
  function drawCar(x,y,angle,id,scale=1,glow=false){const car=cars[id]||cars.spectre;if(glow){ctx.save();ctx.shadowColor='#40e0cf';ctx.shadowBlur=18;ctx.fillStyle='#40e0cf22';ctx.beginPath();ctx.ellipse(x,y,25*scale,43*scale,angle,0,Math.PI*2);ctx.fill();ctx.restore();}drawSprite(car.asset,x,y,54*scale,96*scale,angle+Math.PI/2);}
  function drawFoot(x,y,angle,color,isPlayer=false){ctx.save();ctx.translate(x,y);ctx.rotate(angle);ctx.fillStyle='#05090d88';ctx.beginPath();ctx.ellipse(0,7,13,8,0,0,Math.PI*2);ctx.fill();ctx.fillStyle=color;ctx.beginPath();ctx.roundRect(-8,-11,16,23,5);ctx.fill();ctx.fillStyle='#d7c9aa';ctx.beginPath();ctx.arc(0,-13,7,0,Math.PI*2);ctx.fill();ctx.fillStyle='#29343b';ctx.beginPath();ctx.arc(0,-15,7,Math.PI,Math.PI*2);ctx.fill();ctx.strokeStyle='#121a1e';ctx.lineWidth=4;ctx.beginPath();ctx.moveTo(0,-2);ctx.lineTo(18,-4);ctx.stroke();ctx.restore();if(isPlayer&&weapon){const im=images[weapon.asset];if(im&&im.complete){ctx.save();ctx.translate(x,y);ctx.rotate(angle+Math.PI);ctx.globalAlpha=.92;ctx.drawImage(im,5,-4,34,10);ctx.restore();}}}
  function drawLabel(name,x,y,color){ctx.font='bold 10px ui-monospace,monospace';ctx.textAlign='center';ctx.fillStyle='#071018cc';ctx.fillRect(x-36,y-30,72,15);ctx.fillStyle=color;ctx.fillText(name.toUpperCase().slice(0,12),x,y-19);}
  function drawScene(){
    const w=view.w,h=view.h;ctx.setTransform(view.dpr,0,0,view.dpr,0,0);ctx.clearRect(0,0,w,h);
    camera.x=clamp(player.x-w/2,0,WORLD.w-w);camera.y=clamp(player.y-h/2,0,WORLD.h-h);
    ctx.save();ctx.translate(-camera.x,-camera.y);drawGround();
    for(const p of pickups){if(p.taken)continue;const pulse=1+Math.sin(elapsed*3+p.x)*.08;ctx.save();ctx.globalAlpha=.25;ctx.fillStyle=p.type==='med'?'#fb6570':p.type==='armor'?'#65b8ff':'#efc36b';ctx.beginPath();ctx.arc(p.x,p.y,24*pulse,0,Math.PI*2);ctx.fill();ctx.restore();drawSprite(p.asset,p.x,p.y,38,38,0);}
    for(const b of bots){if(b.dead)continue;if(b.vehicle)drawCar(b.x,b.y,b.angle,b.carId,.78);else drawFoot(b.x,b.y,b.angle,b.color,false);drawLabel(b.name,b.x,b.y,b.color);if(b.health<100){ctx.fillStyle='#081117';ctx.fillRect(b.x-20,b.y-38,40,4);ctx.fillStyle='#fb7e71';ctx.fillRect(b.x-20,b.y-38,40*b.health/100,4);}}
    for(const r of remotePlayers.values()){if(Date.now()-r.ts>4500)continue;if(r.vehicle)drawCar(r.x,r.y,r.angle,r.carId||'spectre',.88,true);else drawFoot(r.x,r.y,r.aim||r.angle,r.color||'#54e3d2',false);drawLabel(r.name||'PLAYER',r.x,r.y,'#68e7d7');}
    if(player.vehicle)drawCar(player.x,player.y,player.angle,player.carId,1,true);else drawFoot(player.x,player.y,player.aim,'#44d8cb',true);
    // Projectiles and impacts.
    for(const q of bullets){ctx.strokeStyle=q.color;ctx.lineWidth=2;ctx.globalAlpha=.8;ctx.beginPath();ctx.moveTo(q.x-q.vx*.018,q.y-q.vy*.018);ctx.lineTo(q.x,q.y);ctx.stroke();ctx.globalAlpha=1;ctx.fillStyle=q.color;ctx.beginPath();ctx.arc(q.x,q.y,2.5,0,Math.PI*2);ctx.fill();}
    for(const p of particles){ctx.globalAlpha=Math.max(0,p.life/p.max);if(p.type==='flash'){ctx.fillStyle='#ffe4a5';ctx.beginPath();ctx.arc(p.x,p.y,12*(p.life/p.max),0,Math.PI*2);ctx.fill();}else{ctx.fillStyle='#ffb26c';ctx.beginPath();ctx.arc(p.x,p.y,4,0,Math.PI*2);ctx.fill();}}ctx.globalAlpha=1;
    ctx.restore();drawMiniMap();
  }
  function drawMiniMap(){const w=150,h=150;mctx.clearRect(0,0,w,h);mctx.fillStyle='#09171b';mctx.fillRect(0,0,w,h);mctx.strokeStyle='#2b6664';mctx.lineWidth=1;mctx.strokeRect(1,1,w-2,h-2);const sx=w/WORLD.w,sy=h/WORLD.h;mctx.fillStyle='#2a3c40';for(const b of buildings)mctx.fillRect(b.x*sx,b.y*sy,b.w*sx,b.h*sy);for(const p of pickups){if(!p.taken){mctx.fillStyle='#e6b85e';mctx.fillRect(p.x*sx-1,p.y*sy-1,3,3);}}for(const b of bots){if(!b.dead){mctx.fillStyle='#f17675';mctx.beginPath();mctx.arc(b.x*sx,b.y*sy,2.5,0,Math.PI*2);mctx.fill();}}for(const r of remotePlayers.values()){mctx.fillStyle='#72e8dc';mctx.beginPath();mctx.arc(r.x*sx,r.y*sy,3,0,Math.PI*2);mctx.fill();}mctx.fillStyle='#ffffff';mctx.beginPath();mctx.arc(player.x*sx,player.y*sy,3.5,0,Math.PI*2);mctx.fill();mctx.strokeStyle='#ffffff88';mctx.beginPath();mctx.arc(player.x*sx,player.y*sy,7,0,Math.PI*2);mctx.stroke();}
  function updateHud(now){if(now-lastHud<120)return;lastHud=now;$('healthText').textContent=Math.round(player.health);$('healthBar').style.width=clamp(player.health,0,100)+'%';$('armorText').textContent=Math.round(player.armor);$('armorBar').style.width=clamp(player.armor,0,100)+'%';$('ammoNow').textContent=player.ammo;$('ammoReserve').textContent=player.reserve;$('reloadHint').textContent=player.reload>0?'ŞARJÖR DEĞİŞİYOR':'R  ·  ŞARJÖR';$('killCount').textContent=String(player.score).padStart(2,'0');$('playerCount').textContent=String(1+remotePlayers.size).padStart(2,'0');$('rosterCount').textContent=String(1+remotePlayers.size).padStart(2,'0')+' / 12';$('carLabel').textContent=cars[player.carId].name;$('fpsLabel').textContent=Math.round(fps)+' FPS';$('toast').classList.toggle('show',now<toastUntil);$('centerMessage').classList.toggle('show',player.deadUntil>now);if(player.deadUntil>now){$('centerMessage').querySelector('b').textContent='SAHADAN DÜŞTÜN';$('centerMessage').querySelector('span').textContent='YENİDEN DOĞUŞ '+Math.ceil((player.deadUntil-now)/1000);}}
  function updateRoster(){const roster=$('roster');roster.innerHTML='';const all=[{id:playerId,name:playerName,color:'#49e4d1'},...Array.from(remotePlayers.values())];all.forEach(p=>{const row=document.createElement('div');row.className='roster-player';const dot=document.createElement('span');dot.className='roster-dot';dot.style.background=p.color||'#49e4d1';const name=document.createElement('b');name.textContent=String(p.name||'PLAYER').toUpperCase().slice(0,18);const sub=document.createElement('small');sub.textContent=p.id===playerId?'SEN':'ÇEVRİM İÇİ';row.append(dot,name,sub);roster.append(row);});}
  function networkEmit(event,payload){if(!onlineReady||!channel)return;channel.send({type:'broadcast',event,payload}).catch(()=>{});}
  async function connectOnline(){
    if(!onlineWanted)return;
    if(!CFG.supabase||!CFG.supabase.url||!CFG.supabase.anonKey||!CFG.supabase.accessToken||!CFG.supabase.refreshToken){$('networkText').textContent='SUPABASE OTURUMU BULUNAMADI';$('liveDot').style.background='#ff9c52';addChat('SİSTEM','Çevrim içi bağlantı için Supabase oturumu gerekli.',true);return;}
    try{
      const mod=await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm');
      sb=mod.createClient(CFG.supabase.url,CFG.supabase.anonKey,{auth:{persistSession:false,autoRefreshToken:true,detectSessionInUrl:false}});
      const {error:setErr}=await sb.auth.setSession({access_token:CFG.supabase.accessToken,refresh_token:CFG.supabase.refreshToken});if(setErr)throw setErr;
      channel=sb.channel('nexora-street-ops:'+room,{config:{private:true,broadcast:{self:false},presence:{key:playerId}}});
      channel.on('broadcast',{event:'player'},({payload})=>{if(!payload||payload.id===playerId||!Number.isFinite(payload.x)||!Number.isFinite(payload.y))return;const prev=remotePlayers.get(payload.id);remotePlayers.set(payload.id,{...payload,x:prev?prev.x:payload.x,y:prev?prev.y:payload.y,targetX:payload.x,targetY:payload.y,ts:Date.now()});});
      channel.on('broadcast',{event:'chat'},({payload})=>{if(payload&&payload.id!==playerId&&typeof payload.text==='string')addChat(payload.name,payload.text,false);});
      channel.on('broadcast',{event:'shot'},({payload})=>{if(!payload||payload.id===playerId||!Number.isFinite(payload.angle))return;const w=weapons.find(x=>x.id===payload.weapon)||weapons[0];for(let i=0;i<Math.min(payload.pellets||1,8);i++){const a=payload.angle+rand(-(payload.spread||0),payload.spread||0);bullets.push({x:payload.x,y:payload.y,vx:Math.cos(a)*(payload.speed||800),vy:Math.sin(a)*(payload.speed||800),owner:'remote',damage:payload.damage||w.damage,life:1.1,color:'#79d7ff'});}});
      channel.on('presence',{event:'sync'},()=>{if(channel){const state=channel.presenceState();const present=new Set();Object.values(state).flat().forEach(p=>{if(p&&p.id&&p.id!==playerId){present.add(p.id);if(!remotePlayers.has(p.id))remotePlayers.set(p.id,{...p,x:player.x,y:player.y,targetX:player.x,targetY:player.y,angle:-Math.PI/2,aim:-Math.PI/2,ts:Date.now()});}});for(const [id,p] of remotePlayers){if(!present.has(id)&&Date.now()-p.ts>4000)remotePlayers.delete(id);}updateRoster();}});
      channel.subscribe(async status=>{
        if(status==='SUBSCRIBED'){
          onlineReady=true;$('liveDot').style.background='#48e0b7';$('networkText').textContent='CANLI · '+room;addChat('SİSTEM','Çevrim içi arenaya bağlandın. Sohbet ve oyuncu hareketleri canlı aktarılıyor.',true);
          await channel.track({id:playerId,name:playerName,color:player.color,joined_at:Date.now()});updateRoster();
        }else if(status==='CHANNEL_ERROR'||status==='TIMED_OUT'||status==='CLOSED'){$('networkText').textContent='BAĞLANTI KOPTU · YEREL DEVAM';$('liveDot').style.background='#ff9c52';onlineReady=false;}
      });
    }catch(err){console.error('Realtime connection error',err);$('networkText').textContent='ÇEVRİM İÇİ BAĞLANTI HATASI';$('liveDot').style.background='#ff9c52';addChat('SİSTEM','Bağlantı kurulamadı. Supabase ayarlarını ve internet erişimini kontrol et.',true);}
  }
  function sendPlayerState(now){if(!onlineReady||now-lastNet<150)return;lastNet=now;networkEmit('player',{id:playerId,name:playerName,x:player.x,y:player.y,angle:player.angle,aim:player.aim,vehicle:player.vehicle,carId:player.carId,weaponId:player.weaponId,health:player.health,color:player.color,score:player.score,ts:Date.now()});}
  function tick(now){const dt=Math.min(.04,(now-last)/1000||0);last=now;elapsed+=dt;fpsFrames++;fpsTime+=dt;if(fpsTime>.7){fps=fpsFrames/fpsTime;fpsFrames=0;fpsTime=0;}
    updatePlayer(dt,now);updateBots(dt,now);updateBullets(dt,now);sendPlayerState(now);
    for(const [id,p] of remotePlayers){p.x+=(p.targetX-p.x)*Math.min(1,dt*11);p.y+=(p.targetY-p.y)*Math.min(1,dt*11);if(Date.now()-p.ts>4500)remotePlayers.delete(id);}if(now-lastPresence>1800){lastPresence=now;updateRoster();}
    drawScene();updateHud(now);requestAnimationFrame(tick);
  }
  function canvasPos(e){const r=canvas.getBoundingClientRect();return {x:e.clientX-r.left,y:e.clientY-r.top};}
  canvas.addEventListener('pointermove',e=>{const p=canvasPos(e);mouse.x=p.x;mouse.y=p.y;mouse.valid=true;});
  canvas.addEventListener('pointerdown',e=>{if(e.button===0){canvas.setPointerCapture(e.pointerId);const p=canvasPos(e);mouse.x=p.x;mouse.y=p.y;mouse.valid=true;mouse.down=true;fire();}});
  window.addEventListener('pointerup',e=>{mouse.down=false;});
  window.addEventListener('keydown',e=>{if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space'].includes(e.code))e.preventDefault();keys[e.code]=true;if(e.repeat)return;if(e.code==='KeyE')toggleVehicle();if(e.code==='KeyR')reload();if(e.code.startsWith('Digit')){const n=Number(e.code.slice(5));if(n>=1&&n<=5)updateWeapon(n-1);}if(e.code==='Escape'){mouse.down=false;fireHeld=false;}});
  window.addEventListener('keyup',e=>{keys[e.code]=false;});
  function setupStick(pad,knob,kind){let pointer=null;const move=e=>{if(pointer!==e.pointerId)return;const r=pad.getBoundingClientRect();const cx=r.left+r.width/2,cy=r.top+r.height/2,dx=e.clientX-cx,dy=e.clientY-cy,len=Math.hypot(dx,dy)||1,max=r.width*.34,k=Math.min(1,max/len);const x=dx*k,y=dy*k;knob.style.transform=`translate(${x}px,${y}px)`;const val={x:x/max,y:y/max};if(kind==='move')moveJoy=val;else aimJoy=val;};const end=e=>{if(pointer!==e.pointerId)return;pointer=null;knob.style.transform='';if(kind==='move')moveJoy={x:0,y:0};else aimJoy={x:0,y:0};};pad.addEventListener('pointerdown',e=>{e.preventDefault();pointer=e.pointerId;pad.setPointerCapture(pointer);move(e);});pad.addEventListener('pointermove',move);pad.addEventListener('pointerup',end);pad.addEventListener('pointercancel',end);}
  setupStick($('movePad'),$('moveKnob'),'move');setupStick($('aimPad'),$('aimKnob'),'aim');
  $('fireBtn').addEventListener('pointerdown',e=>{e.preventDefault();fireHeld=true;fire();});['pointerup','pointercancel','lostpointercapture'].forEach(ev=>$('fireBtn').addEventListener(ev,()=>fireHeld=false));
  $('vehicleBtn').addEventListener('click',toggleVehicle);$('reloadBtn').addEventListener('click',reload);
  if(onlineWanted)connectOnline();else addChat('SİSTEM','Bot arenası başladı. WASD ile sür, E ile araçtan in, fareni hedefe çevirip ateş et.',true);
  addChat('SİSTEM','İpucu: 1-5 ile silah değiştir. Nitro için SHIFT. /help sohbet komutları.',true);
  requestAnimationFrame(tick);
  window.addEventListener('beforeunload',()=>{try{if(channel)sb.removeChannel(channel);}catch(_){}});
})();
