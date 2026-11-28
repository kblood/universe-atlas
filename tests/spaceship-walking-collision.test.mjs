import test from 'node:test';
import assert from 'node:assert/strict';
import {canWalk,generateShip,moveCrewWithCollision,roomAt} from '../src/spaceship-lab/layout.ts';
import {canOccupyCrewPosition,supportsDeckTraversal,verticalHatchLanding} from '../src/spaceship-lab/crew-collision.ts';

for(const seed of ['walk-collision-a','walk-collision-b','walk-collision-c']){
  test(`crew capsule crosses only open or failed-open door apertures (${seed})`,()=>{
    const layout=generateShip(seed),open=new Map(layout.doors.map(door=>[door.id,{open:true,health:100}]));
    for(const door of layout.doors){
      const closed=new Map(open);closed.set(door.id,{open:false,health:100});
      const failed=new Map(open);failed.set(door.id,{open:false,health:0});
      assert.equal(canWalk(layout,closed,door.x,door.z),false,`${door.id} blocks the capsule when sealed`);
      assert.equal(canWalk(layout,open,door.x,door.z),true,`${door.id} admits the capsule when open`);
      assert.equal(canWalk(layout,failed,door.x,door.z),true,`${door.id} remains passable when failed open despite a retained closed command`);

      const innerEdge=door.axis==='x'?{x:door.x,z:door.z+0.65}:{x:door.x+0.65,z:door.z};
      const outsideEdge=door.axis==='x'?{x:door.x,z:door.z+0.650001}:{x:door.x+0.650001,z:door.z};
      assert.equal(canWalk(layout,open,innerEdge.x,innerEdge.z),true,`${door.id} admits the capsule at its usable aperture edge`);
      assert.equal(canWalk(layout,open,outsideEdge.x,outsideEdge.z),false,`${door.id} blocks the capsule outside its usable aperture`);
    }
  });
}

test('crew can cross through the matching hatch when a wide room has multiple doors on one wall',()=>{
  const layout={version:3,seed:'wide-corridor-multiple-hatches',width:20,length:12,
    crewSpawn:{roomId:'wide-corridor',x:0,z:0,deck:0},
    rooms:[
      {id:'wide-corridor',name:'Wide corridor',x:0,z:0,width:8,depth:12,color:0,component:'console',deck:0},
      {id:'upper-side-room',name:'Upper side room',x:7,z:-3,width:6,depth:6,color:0,component:'storage',deck:0},
      {id:'lower-side-room',name:'Lower side room',x:7,z:3,width:6,depth:6,color:0,component:'storage',deck:0},
    ],
    doors:[
      {id:'upper-hatch',a:'wide-corridor',b:'upper-side-room',x:4,z:-3,axis:'x'},
      {id:'lower-hatch',a:'wide-corridor',b:'lower-side-room',x:4,z:3,axis:'x'},
    ]};
  const doors=new Map([['upper-hatch',{open:false,health:100}],['lower-hatch',{open:true,health:100}]]);
  assert.equal(canWalk(layout,doors,3.7,3),true,
    'the sealed first hatch on the shared wall does not hide the open hatch at the crew position');
  doors.set('lower-hatch',{open:false,health:100});
  assert.equal(canWalk(layout,doors,3.7,3),false,'the selected hatch still blocks movement while sealed');
  doors.set('lower-hatch',{open:false,health:0});
  assert.equal(canWalk(layout,doors,3.7,3),true,'the selected hatch remains passable if it fails open');
});

test('every generated compartment remains reachable from the bridge through deck doors',()=>{
  for(let sample=0;sample<128;sample++){
    const layout=generateShip(`deck-connectivity-${sample}`);
    const bridge=layout.rooms.find(room=>room.name==='Bridge');
    assert.ok(bridge,'generated deck retains its bridge');
    const reachable=new Set([bridge.id]);
    let expanded=true;
    while(expanded){
      expanded=false;
      for(const door of layout.doors){
        if(reachable.has(door.a)&&!reachable.has(door.b)){reachable.add(door.b);expanded=true;}
        else if(reachable.has(door.b)&&!reachable.has(door.a)){reachable.add(door.a);expanded=true;}
      }
    }
    assert.deepEqual([...reachable].sort(),layout.rooms.map(room=>room.id).sort(),
      `seed ${layout.seed} connects every generated compartment to ${bridge.id}`);
  }
});

test('crew capsule rejects positions outside generated compartments',()=>{
  const layout=generateShip('walk-collision-b'),open=new Map(layout.doors.map(door=>[door.id,{open:true,health:100}]));
  assert.equal(canWalk(layout,open,layout.width/2+1,0),false);
  assert.equal(canWalk(layout,open,0,layout.length/2+1),false);
  assert.equal(canWalk(layout,open,0,0,-0.01),false);
});

test('bounded crew movement crosses open routes and stops at sealed or failed-open bulkheads',()=>{
  const layout=generateShip('walk-central-spine-collision'),bridge=layout.rooms.find(room=>room.name==='Bridge');
  const hub=layout.rooms.find(room=>room.name==='Transit hub');
  assert.ok(bridge&&hub);
  const door=layout.doors.find(candidate=>(candidate.a===bridge.id&&candidate.b===hub.id)||
    (candidate.a===hub.id&&candidate.b===bridge.id));
  assert.ok(door,'the generated central spine connects bridge to transit hub');
  const move=(state)=>moveCrewWithCollision(layout,state,layout.crewSpawn.x,layout.crewSpawn.z,
    hub.x-layout.crewSpawn.x,hub.z-layout.crewSpawn.z);
  const sealed=new Map(layout.doors.map(spec=>[spec.id,{open:true,health:100}]));
  sealed.set(door.id,{open:false,health:100});
  const stopped=move(sealed);
  assert.equal(roomAt(layout,stopped.x,stopped.z)?.id,bridge.id,'substeps cannot tunnel through a sealed bulkhead');
  assert.ok(Math.abs(stopped.z-layout.crewSpawn.z)<Math.abs(hub.z-layout.crewSpawn.z),
    'the crew remains on the bridge side of the sealed doorway');

  const opened=new Map(sealed);opened.set(door.id,{open:true,health:100});
  const crossed=move(opened);
  assert.equal(roomAt(layout,crossed.x,crossed.z)?.id,hub.id,'the same displacement crosses an open bulkhead');

  const failedOpen=new Map(sealed);failedOpen.set(door.id,{open:false,health:0});
  const crossedFailed=move(failedOpen);
  assert.equal(roomAt(layout,crossedFailed.x,crossedFailed.z)?.id,hub.id,
    'a failed-open bulkhead remains physically traversable despite its retained closed command');
});

test('crew occupancy checks only fixtures and docked craft on the queried deck',()=>{
  const layout={version:3,seed:'overlapping-deck-occupancy',width:12,length:12,
    crewSpawn:{roomId:'upper',x:4,z:4,deck:1},doors:[],
    rooms:[
      {id:'lower',name:'Lower',deck:0,x:4,z:4,width:12,depth:12,color:0,component:'console'},
      {id:'upper',name:'Upper',deck:1,x:4,z:4,width:8,depth:8,color:0,component:'console'},
    ],
    dockedCraft:[{id:'lower-craft',name:'Lower craft',x:4,z:4,widthM:6,lengthM:6,heightM:2,rotated:false,deck:0}]};
  const doors=new Map();
  const lowerFixture={x:4-12*0.27,z:4-12*0.29};
  assert.equal(roomAt(layout,lowerFixture.x,lowerFixture.z,0)?.id,'lower');
  assert.equal(roomAt(layout,lowerFixture.x,lowerFixture.z,1)?.id,'upper');
  assert.equal(canOccupyCrewPosition(layout,doors,lowerFixture.x,lowerFixture.z,0),false,
    'the lower-deck fixture blocks crew on its own deck');
  assert.equal(canOccupyCrewPosition(layout,doors,lowerFixture.x,lowerFixture.z,1),true,
    'the same X/Z remains clear above the lower-deck fixture');
  assert.equal(canOccupyCrewPosition(layout,doors,6.5,4,0),false,
    'the lower-deck docked craft occupies its own berth');
  assert.equal(canOccupyCrewPosition(layout,doors,6.5,4,1),true,
    'the lower-deck craft footprint does not block the matching position above it');
});

test('multi-deck walking requires a valid adjacent hatch path to every populated deck',()=>{
  const layout={version:3,seed:'three-deck-walk',width:16,length:16,
    crewSpawn:{roomId:'lower',x:0,z:0,deck:0},
    rooms:[0,1,2].map(deck=>({id:`room-${deck}`,name:`Deck ${deck+1}`,deck,x:0,z:0,width:16,depth:16,color:0,component:'console'})),
    doors:[
      {id:'hatch-01',a:'room-0',b:'room-1',x:0,z:0,axis:'vertical',deck:0,upperDeck:1},
      {id:'hatch-12',a:'room-1',b:'room-2',x:0,z:0,axis:'vertical',deck:1,upperDeck:2},
    ]};
  assert.equal(supportsDeckTraversal(layout),true,'a connected chain across adjacent decks enables walking');
  assert.equal(supportsDeckTraversal({...layout,doors:layout.doors.slice(0,1)}),false,'an isolated populated deck keeps walk mode disabled');
  assert.equal(supportsDeckTraversal({...layout,doors:[{...layout.doors[0],upperDeck:2},layout.doors[1]]}),false,'a hatch with mismatched deck metadata does not count as a path');
});

test('crew can use only an open vertical hatch and lands outside its shaft on the connected deck',()=>{
  const layout={version:3,seed:'vertical-hatch-landing',width:16,length:16,
    crewSpawn:{roomId:'lower',x:0,z:0,deck:0},
    rooms:[
      {id:'lower',name:'Lower',deck:0,x:0,z:0,width:16,depth:16,color:0,component:'console'},
      {id:'upper',name:'Upper',deck:1,x:0,z:0,width:16,depth:16,color:0,component:'console'},
    ],doors:[{id:'hatch',a:'lower',b:'upper',x:0,z:0,axis:'vertical',deck:0,upperDeck:1}]};
  assert.equal(verticalHatchLanding(layout,new Map([['hatch',{open:false,health:100}]]),'hatch',0),undefined,'a closed hatch cannot be used');
  for(const state of [{open:true,health:100},{open:false,health:0}]){
    const landing=verticalHatchLanding(layout,new Map([['hatch',state]]),'hatch',0);
    assert.ok(landing,'open and failed-open hatches admit a transition');
    assert.equal(landing.deck,1);
    assert.equal(landing.roomId,'upper');
    assert.ok(Math.hypot(landing.x,landing.z)>1.15,'landing clears the 2 × 2 m hatch footprint');
    assert.equal(canOccupyCrewPosition(layout,new Map([['hatch',state]]),landing.x,landing.z,landing.deck),true);
  }
  assert.equal(verticalHatchLanding(layout,new Map([['hatch',{open:true,health:100}]]),'hatch',1)?.deck,0,'the same hatch is traversable in both directions');
});
