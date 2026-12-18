import assert from 'node:assert/strict';
import {
  ACTIONS, DEFAULT_BINDINGS, aliases, bindingLabel, codeLabel, normalizeBindings, rebind, validBinding
} from '../src/bindings.js';
import {createControls} from '../src/controls.js';
import {GRABS} from '../src/physics.js';
import {loadProfile, newProfile, saveProfile} from '../src/profile.js';

const defaults = normalizeBindings();
assert.deepEqual(defaults, DEFAULT_BINDINGS);
assert.deepEqual(ACTIONS, Object.keys(defaults.keyboard));
assert.deepEqual(GRABS.map(g => defaults.pad[g]), [2,3,1,4,5,12,13]);
assert.equal(bindingLabel(undefined,'keyboard','left'), 'A');
assert.equal(bindingLabel(undefined,'pad','jump'), 'A');
assert.equal(codeLabel('Digit4'), '4');
assert.equal(codeLabel('Numpad4'), 'Num 4');
assert.equal(codeLabel('ArrowLeft'), '←');
assert.equal(codeLabel(0), 'A');
assert.equal(codeLabel(16), '');
for (const value of [0, false, null, 'Key+', '<svg>', 'Tab', 'Escape', 'Enter', 'F5', 'constructor']) {
  assert.equal(validBinding('keyboard','jump',value), false);
  assert.deepEqual(rebind(defaults,'keyboard','jump',value), defaults);
}
for (const value of [null, false, -1, 16, 1.3, '1', 'KeyC', NaN])
  assert.equal(validBinding('pad','camera',value), false);
assert.equal(validBinding('pad','spinLeft',2), false);
const remapped = rebind(rebind(defaults,'keyboard','brake','KeyW'),'pad','tail',0);
assert.equal(remapped.keyboard.tuck, 'KeyS');
assert.equal(remapped.pad.jump, 1);
assert.equal(defaults.keyboard.tuck, 'KeyW');
assert.equal(defaults.pad.jump, 0);
assert.deepEqual(normalizeBindings(JSON.parse(JSON.stringify(remapped))), remapped);
const profile = newProfile();
profile.settings.bindings = remapped;
let saved;
assert.ok(saveProfile(profile,{setItem:(_,value)=>saved=value}));
assert.deepEqual(loadProfile({getItem:()=>saved}).settings.bindings, remapped);
assert.deepEqual(newProfile().settings.bindings, defaults);
assert.deepEqual(normalizeBindings({keyboard:[], pad:'corrupt'}), defaults);
const partial = normalizeBindings({keyboard:{left:'KeyD', right:'KeyD', jump:'Enter', extra:'KeyJ'}});
assert.equal(partial.keyboard.left, 'KeyD');
assert.equal(partial.keyboard.right, 'KeyA');
assert.equal(partial.keyboard.jump, 'Space');
assert.equal(partial.keyboard.extra, undefined);
assert.deepEqual(aliases(rebind(defaults,'keyboard','tuck','KeyV'),'shifty'), []);
assert.deepEqual(aliases(defaults,'shifty'), ['KeyV']);

// Exercise the real event handlers with local event targets. Global DOM
// objects and the machine's actual input devices are never needed.
function driver(view='run') {
  const hw = {
    view, bindings: undefined, commands: [], captures: [], interruptions: 0,
    pad: {
      index:0, connected:false, mapping:'standard', axes:[0,0,0,0],
      buttons:Array.from({length:17}, () => ({value:0, pressed:false}))
    }
  };
  const host = Object.assign(new EventTarget(), {
    navigator:{getGamepads:()=>[null,hw.pad]}, document:new EventTarget(),
    innerWidth:1200, innerHeight:720
  });
  const c = hw.controls = createControls(host, {
    view:()=>hw.view, playing:()=>hw.view==='run', bindings:()=>hw.bindings,
    blur:()=>hw.interruptions++,
    key(code){
      hw.commands.push(code);
      hw.onKey?.(code);
      return true;
    },
    capture(device,action,value){
      hw.captures.push([device,action,value]);
      if(value!==null)hw.bindings=rebind(hw.bindings,device,action,value);
    }
  },host);
  hw.read = options => c.read({steering:1, ...options});
  hw.emit = (name,fields) => !host.dispatchEvent(Object.assign(new Event(name,{cancelable:true}),fields));
  hw.down = (code,fields) => hw.emit('keydown',{code,...fields});
  hw.up = code => hw.emit('keyup',{code});
  hw.button = (i,value) => {
    hw.pad.connected=true;
    hw.pad.buttons[i]={value,pressed:value>.5};
    c.poll();
  };
  hw.visible = value => {
    host.document.hidden=!value;
    host.document.dispatchEvent(new Event('visibilitychange'));
  };
  hw.touch = name => {
    const node = {
      dataset:{control:name}, setPointerCapture:id=>node.captured=id,
      hasPointerCapture:id=>node.captured===id, releasePointerCapture:()=>node.captured=null,
      classList:{add:()=>node.on=true, remove:()=>node.on=false},
      style:{setProperty:()=>node.moved=true, removeProperty:()=>node.moved=false}
    };
    host.closest=()=>node;
    hw.emit('pointerdown',{pointerType:'touch',pointerId:1,clientX:0,clientY:0});
    return node;
  };
  return hw;
}
const neutral={steer:0,lean:0,brake:0,jump:false,spin:0,flip:0,grab:''};
const keyboard = driver();
assert.deepEqual(keyboard.read(), neutral);
for(const [code,field,value] of [
  ['KeyA','steer',-1], ['ArrowRight','steer',1], ['KeyW','lean',1], ['KeyX','lean',-1],
  ['ShiftLeft','brake',1], ['ArrowDown','brake',1], ['Space','jump',true],
  ['KeyF','flip',-1], ['KeyB','flip',1], ['KeyQ','spin',-1], ['KeyE','spin',1],
  ['KeyZ','grab','mute'], ['KeyV','grab','shifty'],
  ...GRABS.map((name,i)=>['Digit'+(i+1),'grab',name])
]){
  assert.ok(keyboard.down(code));
  assert.deepEqual(keyboard.read(), {...neutral,[field]:value});
  keyboard.up(code);
  assert.deepEqual(keyboard.read(), neutral);
}
keyboard.down('KeyS'); keyboard.down('ShiftRight'); keyboard.up('KeyS');
assert.equal(keyboard.read().brake, 1);
keyboard.up('ShiftRight');
keyboard.down('KeyB');
assert.equal(keyboard.read({invert:true}).flip,-1);
keyboard.up('KeyB');
keyboard.down('Space'); keyboard.up('Space');
assert.ok(keyboard.read().jump);
assert.ok(!keyboard.read().jump);

// Capture a held action, ignore auto-repeat and reserve fixed keys.
assert.ok(keyboard.controls.capture('keyboard','jump'));
keyboard.down('KeyQ',{repeat:true});
keyboard.down('Enter');
assert.deepEqual(keyboard.captures, []);
keyboard.down('ArrowLeft');
assert.deepEqual(keyboard.captures, [['keyboard','jump','ArrowLeft']]);
assert.deepEqual(keyboard.read(), neutral);
keyboard.down('ArrowLeft',{repeat:true});
assert.deepEqual(keyboard.read(), neutral);
keyboard.up('ArrowLeft'); keyboard.down('ArrowLeft');
assert.deepEqual(keyboard.read(), {...neutral,jump:true});
keyboard.up('ArrowLeft');
keyboard.down('Space');
assert.deepEqual(keyboard.read(), neutral);
keyboard.up('Space');
keyboard.controls.capture('keyboard','spinRight');
keyboard.down('KeyZ'); keyboard.up('KeyZ'); keyboard.down('KeyZ');
assert.deepEqual(keyboard.read(), {...neutral,spin:1});
keyboard.controls.capture('keyboard','left');
keyboard.down('Escape');
assert.deepEqual(keyboard.captures.at(-1), ['keyboard','left',null]);
assert.deepEqual(keyboard.commands, []);

// Dispatch the same canonical shortcut from gate, run and replay. A
// former shortcut must not keep firing after its primary has changed.
const menus = driver('gate');
menus.bindings = rebind(remapped,'keyboard','camera','KeyG');
for(const view of ['gate','run','replay']){
  menus.view=view;
  menus.down('KeyC'); menus.up('KeyC');
  menus.down('KeyG'); menus.up('KeyG');
  menus.down('Escape');
  assert.deepEqual(menus.commands.splice(0), ['KeyG','KeyC','Escape']);
}
menus.bindings=rebind(menus.bindings,'keyboard','camera','ArrowLeft');
menus.down('KeyG'); menus.down('ArrowLeft'); menus.down('Enter'); menus.down('Space');
assert.deepEqual(menus.commands.splice(0), ['ArrowLeft','Enter','Space']);
menus.view='inspect';
menus.bindings=rebind(menus.bindings,'keyboard','guide','KeyL');
menus.down('KeyL'); menus.down('NumpadSubtract'); menus.down('Digit0');
assert.deepEqual(menus.commands.splice(0), ['KeyL','NumpadSubtract','Digit0']);
menus.view='gate';
menus.onKey=code=>{
  if(code==='KeyW'){menus.view='run';menus.controls.clear();}
};
menus.down('KeyS');
assert.equal(menus.read().lean, 1);
menus.up('KeyS');
menus.down('ArrowLeft');
assert.deepEqual(menus.commands, ['KeyW','KeyC']);

const pad=driver();
for(const name of GRABS){
  const button=defaults.pad[name];
  pad.button(button,1);
  assert.deepEqual(pad.read(), {...neutral,grab:name});
  pad.button(button,0);
}
pad.button(6,.42); pad.button(7,.68);
assert.deepEqual(pad.read(), {...neutral,brake:.42,lean:.68});
pad.button(6,0); pad.button(7,0);
pad.pad.axes=[1,-1,-1,1]; pad.controls.poll();
assert.deepEqual(pad.read({steering:.75}), {...neutral,steer:.75,lean:1,spin:-1,flip:1});
pad.pad.axes.fill(0);
pad.controls.capture('pad','camera');
pad.button(16,1);
assert.deepEqual(pad.captures, []);
pad.button(0,1);
assert.deepEqual(pad.captures, [['pad','camera',0]]);
pad.controls.poll();
assert.deepEqual(pad.commands, []);
pad.button(0,0); pad.button(0,1); pad.controls.poll();
assert.deepEqual(pad.commands, ['KeyC']);
pad.button(0,0); pad.button(10,1);
assert.deepEqual(pad.read(), {...neutral,jump:true});
pad.pad.connected=false; pad.controls.poll();
assert.deepEqual(pad.read(), neutral);

// A confirms in menus even if it is a grab on snow. A held confirming
// button cannot capture itself or remain engaged after opening the gate.
const select=driver('settings');
select.onKey=code=>{if(code==='Enter')select.controls.capture('pad','mute');};
select.button(0,1); select.controls.poll();
assert.deepEqual(select.captures, []);
select.button(0,0); select.button(0,1);
assert.deepEqual(select.captures, [['pad','mute',0]]);
select.button(0,0);
select.view='gate';
select.onKey=code=>{if(code==='Enter'){select.view='run';select.controls.clear();}};
select.button(0,1); select.controls.poll();
assert.deepEqual(select.read(), neutral);
select.button(0,0); select.button(0,1);
assert.equal(select.read().grab,'mute');

// Interruption clears keyboard state, touch visuals and analog inputs.
const lost=driver();
const node=lost.touch('stick');
lost.emit('pointermove',{pointerId:1,clientX:100,clientY:0});
assert.ok(node.on && node.moved && lost.read().steer===1);
lost.down('KeyW'); lost.button(0,1);
lost.pad.axes[2]=1; lost.controls.poll();
lost.emit('blur'); lost.visible(false);
assert.equal(lost.interruptions,1);
assert.ok(!node.on && !node.moved && !node.captured);
lost.visible(true); lost.emit('focus'); lost.controls.poll();
assert.deepEqual(lost.read(), neutral);
lost.down('KeyW',{repeat:true});
assert.deepEqual(lost.read(), neutral);
lost.button(0,0); lost.pad.axes[2]=0; lost.controls.poll();
lost.pad.axes[2]=1; lost.button(0,1);
assert.deepEqual(lost.read(), {...neutral,spin:1,jump:true});
lost.controls.capture('pad','guide');
lost.visible(false);
assert.deepEqual(lost.captures, [['pad','guide',null]]);
console.log('Keyboard and gamepad bindings, swaps, capture, menu navigation and interrupted input passed.');


// Holding a brake keeps one immutable input value. A new key sample cannot
// rewrite the record even after the controller is disconnected.
const parked=driver();
parked.down('KeyS');
const heldBrake=parked.read();
assert.ok(Object.isFrozen(heldBrake));
for(let i=0;i<18000;i++)assert.equal(parked.read(),heldBrake);
parked.up('KeyS');
assert.equal(parked.read().brake,0);
assert.equal(heldBrake.brake,1);

const pulses=[];
let resets=0;
parked.pad.vibrationActuator={
  effects:['dual-rumble'],
  playEffect:(kind,values)=>{pulses.push({kind,...values});return Promise.resolve('complete');},
  reset:()=>{resets++;return Promise.resolve();}
};
const feel=(events,on=true)=>parked.controls.feedback({speed:20,t:2,chatter:.73,edge:.72,
    brake:0,grounded:true},events,on);
feel([{type:'crash'}]);
assert.equal(pulses.length,0);
parked.button(6,.32);
feel([]);feel([]);
assert.equal(pulses.length,1);
feel([{type:'land',impact:12,airTime:1.6}]);
assert.equal(pulses.length,2);
assert.ok(pulses[1].strongMagnitude>pulses[0].strongMagnitude);
feel([{type:'land',impact:26,airTime:2.2},{type:'crash'}]);
assert.equal(pulses.length,3);
assert.ok(pulses[2].strongMagnitude>pulses[1].strongMagnitude);
assert.ok(pulses.every(p=>p.kind==='dual-rumble'&&p.duration<300&&
  p.strongMagnitude>=0&&p.strongMagnitude<=1&&p.weakMagnitude>=0&&p.weakMagnitude<=1));
feel([],false);
assert.equal(resets,1);
parked.pad.vibrationActuator.playEffect=()=>Promise.reject(Error('Unsupported'));
feel([{type:'slab'}]);
await Promise.resolve();
parked.controls.clear();
console.log('Repeated key samples, vibration, cancellation and unsupported actuators passed.');
