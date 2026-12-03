const fs = require('fs');
const vm = require('vm');
const path = require('path');

class FakeClassList { add(){} remove(){} toggle(){} }
class FakeElement {
  constructor(id='') { this.id=id; this.style={}; this.dataset={}; this.classList=new FakeClassList(); this.children=[]; this.handlers={}; this.value=''; this.textContent=''; this.innerHTML=''; this.src=''; this.scrollTop=0; this.scrollHeight=0; this.complete=true; this.naturalWidth=32; }
  addEventListener(name,fn){ (this.handlers[name] ||= []).push(fn); }
  append(...items){ this.children.push(...items); }
  appendChild(item){ this.children.push(item); return item; }
  remove(){ this.removed=true; }
  setPointerCapture(){}
  getBoundingClientRect(){ return {left:0,top:0,width:900,height:560}; }
  querySelector(){ return new FakeElement(); }
  get firstChild(){ return this.children[0]; }
  set innerHTMLValue(v){ this.innerHTML=v; }
}
function makeCtx(){
  const grad={addColorStop(){}};
  return new Proxy({createRadialGradient(){return grad;},measureText(){return {width:10};}}, {get(o,k){ if(k in o)return o[k]; return (..._args)=>{}; },set(o,k,v){o[k]=v;return true;}});
}
const ids=['gameCanvas','miniMap','liveDot','modeLabel','roomLabel','killCount','playerCount','playerInitial','playerName','healthText','healthBar','armorText','armorBar','weaponIcon','weaponName','weaponMode','ammoNow','ammoReserve','reloadHint','centerMessage','crosshair','toast','mobileControls','movePad','moveKnob','vehicleBtn','fireBtn','reloadBtn','aimPad','aimKnob','networkText','rosterCount','roster','roomNote','chatLog','chatForm','chatInput','carLabel','loadoutWeapon','loadoutMode','fpsLabel'];
const els=Object.fromEntries(ids.map(id=>[id,new FakeElement(id)]));
els.gameCanvas.getContext=()=>makeCtx(); els.miniMap.getContext=()=>makeCtx();
const document={getElementById:id=>els[id]||(els[id]=new FakeElement(id)),createElement:tag=>new FakeElement(tag)};
let raf=[];
const windowHandlers={};
const window={devicePixelRatio:1,addEventListener(name,fn){(windowHandlers[name] ||= []).push(fn);}};
const context={
  window,document,console,Math,Date,Map,Set,Array,Object,String,Number,Boolean,JSON,performance:{now:()=>1000},
  Image:class{constructor(){this.complete=true;this.naturalWidth=32;this.src='';}},
  ResizeObserver:class{constructor(fn){this.fn=fn;}observe(){this.fn();}},
  requestAnimationFrame:fn=>{raf.push(fn);},
};
window.NEXORA_CONFIG={username:'TEST_PILOT',userId:'test-id',carId:'spectre',weaponId:'rifle',room:'NEON-01',online:false,assets:{}};
const source=fs.readFileSync(path.join(__dirname,'../game/game.js'),'utf8');
vm.runInNewContext(source,context,{filename:'game.js',timeout:3000});
if(!raf.length)throw new Error('Game loop did not schedule a frame');
let frame=raf.shift();frame(1016);
// Keep the game loop running for a few seconds in the mocked canvas environment.
let clock=1016;for(let i=0;i<90;i++){const next=raf.shift();if(!next)throw new Error('Game loop stopped unexpectedly');clock+=16;next(clock);}
// Exercise key, touch, weapon and chat event wiring.
const call=(id,event,payload={})=>(els[id].handlers[event]||[]).forEach(fn=>fn({preventDefault(){},button:0,pointerId:1,clientX:50,clientY:50,...payload}));
els.chatInput.value='smoke test message';call('chatForm','submit');
(windowHandlers.keydown||[]).forEach(fn=>fn({code:'KeyE',repeat:false,preventDefault(){}}));
(windowHandlers.keyup||[]).forEach(fn=>fn({code:'KeyE'}));
call('vehicleBtn','click');
call('fireBtn','pointerdown');
call('fireBtn','pointerup');
for(let i=0;i<12;i++){const next=raf.shift();clock+=16;next(clock);}
if(Number(els.ammoNow.textContent)!==29)throw new Error('Firing did not consume one round');
call('reloadBtn','click');
call('movePad','pointerdown');
call('movePad','pointerup');
if(!els.playerName.textContent.includes('TEST_PILOT'))throw new Error('Player name did not render');
if(els.chatLog.children.length<2)throw new Error('Chat message was not appended');
if(!els.modeLabel.textContent.includes('BOT'))throw new Error('Bot mode did not initialize');
console.log('PASS: 102 game frames rendered, weapon fire/ammo, chat submission and touch controls initialized.');
