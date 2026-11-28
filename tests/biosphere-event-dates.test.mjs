import test from 'node:test';
import assert from 'node:assert/strict';
import { adjacentBiosphereEventDates, canGoToBiosphereHistoryEvent } from '../src/biosphere-event-dates.ts';

const events = [
  {dateMyr:10,kind:'origin'}, {dateMyr:10,kind:'origin'},
  {dateMyr:40,kind:'change'}, {dateMyr:50,kind:'extinction'},
  {dateMyr:80,kind:'change'}, {dateMyr:80,kind:'change'},
  {dateMyr:-1,kind:'invalid'}, {dateMyr:101,kind:'invalid'},
];

test('Biosphere event date stops group simultaneous events around the applied date', () => {
  const unappliedDraftMyr = 10, appliedDateMyr = 50;
  const targets = adjacentBiosphereEventDates(events,appliedDateMyr,0,100);
  assert.deepEqual(targets,{previous:[40,1],next:[80,2],count:4});
  assert.equal(adjacentBiosphereEventDates(events,unappliedDraftMyr,0,100)?.next?.[0],40,
    'using the distinct field draft would produce a different stop');
});

test('Biosphere event date filtering and range checks preserve empty and endpoint states', () => {
  assert.deepEqual(adjacentBiosphereEventDates(events,50,0,100,'change'),
    {previous:[40,1],next:[80,2],count:2});
  assert.deepEqual(adjacentBiosphereEventDates(events,0,0,100),
    {previous:undefined,next:[10,2],count:4});
  assert.deepEqual(adjacentBiosphereEventDates(events,100,0,100),
    {previous:[80,2],next:undefined,count:4});
  assert.deepEqual(adjacentBiosphereEventDates([],50,0,100),
    {previous:undefined,next:undefined,count:0});
  assert.equal(adjacentBiosphereEventDates(events,-1,0,100),null);
  assert.equal(adjacentBiosphereEventDates(events,101,0,100),null);
});

test('Biosphere event navigation ignores fractional and non-finite event timestamps', () => {
  const malformed=[
    ...events,
    {dateMyr:40.5,kind:'fractional'},
    {dateMyr:Number.NaN,kind:'not-a-number'},
    {dateMyr:Number.POSITIVE_INFINITY,kind:'infinite'},
    {dateMyr:Number.NEGATIVE_INFINITY,kind:'infinite'},
  ];
  assert.deepEqual(adjacentBiosphereEventDates(malformed,50,0,100),
    {previous:[40,1],next:[80,2],count:4},
    'only finite integer event years can create timeline stops or change the grouped event count');
});

test('Biosphere Go to event requires a ready view and the exact event in the active filter',()=>{
  const events=[{id:'origin-a',kind:'origin'},{id:'extinction-a',kind:'extinction'}];
  assert.equal(canGoToBiosphereHistoryEvent(true,events,'origin-a',null),true);
  assert.equal(canGoToBiosphereHistoryEvent(false,events,'origin-a',null),false,
    'a retained event cannot appear actionable while a failed view rebuild leaves the lab unavailable');
  assert.equal(canGoToBiosphereHistoryEvent(true,events,'missing',null),false);
  assert.equal(canGoToBiosphereHistoryEvent(true,events,'origin-a','extinction'),false,
    'an event excluded by the selected type cannot be activated');
  assert.equal(canGoToBiosphereHistoryEvent(true,events,'extinction-a','extinction'),true);
});
