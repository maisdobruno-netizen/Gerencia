import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const html=readFileSync(new URL('./garcom.html',import.meta.url),'utf8');
const source=html.match(/<script>([\s\S]+?)<\/script>/)[1];
test('waiter page locks viewport scaling and disables pinch without disabling scroll',()=>{
  assert.match(html,/initial-scale=1,minimum-scale=1,maximum-scale=1,user-scalable=no/);
  assert.match(html,/touch-action:pan-x pan-y/);
  assert.match(html,/font-size:max\(16px,1em\)/);
  const events=new Map();
  runInNewContext(source,{document:{addEventListener:(type,listener,options)=>{events.set(type,listener);assert.equal(options.passive,false);assert.equal(options.capture,true);}}});
  const trigger=(type,props={})=>{
    let blocked=false;
    events.get(type)({cancelable:true,preventDefault(){blocked=true;},...props});
    return blocked;
  };
  for(const type of ['gesturestart','gesturechange','gestureend'])assert.equal(trigger(type),true);
  for(const type of ['touchstart','touchmove']){
    assert.equal(trigger(type,{touches:[{},{}]}),true);
    assert.equal(trigger(type,{touches:[{}]}),false);
  }
  assert.equal(trigger('wheel',{ctrlKey:true}),true);
  assert.equal(trigger('wheel',{ctrlKey:false}),false);
  assert.equal(trigger('gesturechange',{cancelable:false}),false);
  assert.equal(events.has('click'),false);
  assert.equal(events.has('touchend'),false);
});
