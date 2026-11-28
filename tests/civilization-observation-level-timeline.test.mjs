import test from 'node:test';
import assert from 'node:assert/strict';
import {civilizationObservationArcTimeline} from '../src/civilization-observation-level-timeline.ts';
import {civilizationArcTimelineSvg} from '../src/civilization-observation-timeline.ts';

test('arc timeline projection preserves exact levels and distinguishes missing states from null era',()=>{
  const rows=[
    {year:0,arcs:[{id:'arc-a',lineageId:'lin-a',era:0}]},
    {year:10,arcs:[]},
    {year:20,arcs:[{id:'arc-a',lineageId:'lin-a',era:null}]},
    {year:30,arcs:[{id:'arc-a',lineageId:'lin-b',era:7}]},
    {year:40,arcs:[{id:'arc-a',lineageId:'lin-a',era:4}]},
  ];
  const before=structuredClone(rows);
  const samples=civilizationObservationArcTimeline(rows,'arc-a','lin-a');
  assert.deepEqual(samples,[
    {year:0,era:0},{year:10},{year:20,era:null},{year:30},{year:40,era:4},
  ]);
  const svg=civilizationArcTimelineSvg(samples,'arc-a','lin-a',20);
  assert.match(svg,/data-era="0" data-years="0"/);
  assert.match(svg,/data-era="null" data-years="20"/);
  assert.doesNotMatch(svg,/data-years="(?:10|30)"/,'an absent state creates no plotted level');
  assert.match(svg,/data-active-year="20"/);
  assert.deepEqual(rows,before,'render preparation does not mutate the imported artifact');
});
