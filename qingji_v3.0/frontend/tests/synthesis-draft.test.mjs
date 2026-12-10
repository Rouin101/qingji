import test from 'node:test';
import assert from 'node:assert/strict';
import {candidateBlock,appendCandidate} from '../src/synthesis-draft.js';
const project={version:2,lifecycle:{questions:[{id:'q1',text:'哪些困难？'}],observations:[{id:'o1',material_id:'m1',question_id:'q1'}]},materials:[{id:'m1',name:'访谈',enabled:true,consent_status:'confirmed'}]};
const item={text:'仅为候选',citations:[{observation_id:'o1',material_id:'m1',quote:'原话'}]},result={version:2,question_id:'q1',analysis:{findings:[item],limits:['不代表总体']}};
test('candidate includes source identifiers, quote and limits without changing report',()=>{
 const block=candidateBlock(project,result,'findings',item);
 for(const text of ['待核对','访谈','m1','o1','原话','不代表总体'])assert(block.includes(text));
 assert.equal(appendCandidate('作者原文',block),'作者原文\n\n'+block);
 assert.equal(appendCandidate('',block),block);
});
test('old versions and changed source scope cannot be staged',()=>{
 assert.throws(()=>candidateBlock(project,{...result,current:false},'findings',item));
 assert.throws(()=>candidateBlock({...project,version:3},result,'findings',item));
 assert.throws(()=>candidateBlock({...project,materials:[]},result,'findings',item));
 assert.throws(()=>candidateBlock(project,result,'findings',{...item}));
});
test('overflow refuses instead of truncating either current text or candidate',()=>{
 assert.equal(appendCandidate('甲'.repeat(23997),'乙').length,24000);
 assert.throws(()=>appendCandidate('甲'.repeat(23998),'乙'),/不会截断/);
});
test('team wording is staged with provenance and rejected candidates cannot be staged',()=>{
 const event={group:'findings',index:0,status:'confirmed',text:'团队调整后的有限表述',note:'仅对应甲的经历',actor:'小组',created_at:'2026-12-10'};
 const decided={...result,decisions:[event]};
 const block=candidateBlock(project,decided,'findings',item);
 for(const value of ['团队确认采用','仍需报告复核',event.text,event.note,'原话','不代表总体'])assert.ok(block.includes(value));
 assert.throws(()=>candidateBlock(project,{...decided,decisions:[event,{...event,status:'rejected'}]},'findings',item),/暂不采用/);
 assert.ok(candidateBlock(project,{...decided,decisions:[event,{...event,status:'pending'}]},'findings',item).includes('待核对'));
});
