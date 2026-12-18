import assert from 'node:assert/strict';
import {PerspectiveCamera,Vector3} from 'three';
import {compose,setLens,zoomLens,stillCamera} from '../src/photo.js';
import {features} from '../src/course.js';
import {createState} from '../src/physics.js';
import {judgeEye} from '../src/sight.js';

const camera=new PerspectiveCamera(94,16/9,.09,35000);
const aim=new Vector3(),p=setLens(4);
zoomLens(p,100);assert.equal(p.fov,4.8);
zoomLens(p,0);assert.equal(p.fov,.106);
compose(p,'mark');
compose(p,'preset');
assert.equal(p.index,0);
assert.equal(p.mark,true);
zoomLens(p,0);assert.equal(p.fov,10);
compose(p,'preset',4);
for(const f of features){
  const s=createState(f.x,f.d,10);
  for(const [x,y] of [[0,0],[9,-6],[-13,8]]){
    compose(p,'reset');
    compose(p,'turn',x);
    compose(p,'tilt',y);
    stillCamera(camera,s,p,aim);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    if(!x)assert.ok(Math.abs(camera.position.x-judgeEye.x)<1e-6);
    const ndc=aim.project(camera);
    assert.ok(Math.abs(ndc.x)+Math.abs(ndc.y)<1e-6&&ndc.z>=-1&&ndc.z<=1);
  }
}
console.log('Long lens centred at three angles on every feature and preset zoom limits passed.');
