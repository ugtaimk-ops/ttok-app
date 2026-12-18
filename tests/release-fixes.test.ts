import test from 'node:test';
import assert from 'node:assert/strict';
import {refreshVerifiedUser} from '../src/lib/refreshVerifiedUser.ts';
import {needsTutorial,tutorialKey} from '../src/lib/tutorial.ts';
import {acknowledgeConversation,nextPendingConversation,mergeRemoteConversations} from '../src/lib/chatSyncQueue.ts';
test('verification gate waits for refreshed token and does not accept a switched account',async()=>{
 const events:string[]=[];
 const user={emailVerified:true,reload:async()=>{events.push('reload');},getIdToken:async(force:boolean)=>{assert.equal(force,true);events.push('token');return 'fake';}};
 assert.equal(await refreshVerifiedUser(user,()=>true),true);assert.deepEqual(events,['reload','token']);
 events.length=0;assert.equal(await refreshVerifiedUser(user,()=>false),false);assert.deepEqual(events,['reload']);
 user.emailVerified=false;assert.equal(await refreshVerifiedUser(user,()=>true),false);
});
test('tutorial completion is scoped to the signed-in account and current installation',()=>{
 const map=new Map<string,string>();const s={getItem:(k:string)=>map.get(k)||null};
 assert.equal(needsTutorial(s,'a'),true);map.set(tutorialKey('a'),'done');
 assert.equal(needsTutorial(s,'a'),false);assert.equal(needsTutorial(s,'b'),true);
 assert.equal(needsTutorial({getItem:()=>null},'a'),true);
});
const sent={id:'one',title:'test',updatedAt:10,revision:1,pending:true,messages:[{role:'user' as const,text:'first'}]};
test('failed queue entry cannot block later pending conversations',()=>{
 const next={...sent,id:'two'};const retry=new Map([['one',100]]);
 assert.equal(nextPendingConversation([sent,next],retry,50)?.id,'two');
 assert.equal(nextPendingConversation([sent,next],retry,101)?.id,'one');
});
test('acknowledgment rebases newer local edits without duplicating a fork',()=>{
 const local={...sent,updatedAt:20,messages:[...sent.messages,{role:'user' as const,text:'second'}]};
 const saved={...sent,id:'fork',revision:2,pending:false};
 const next=acknowledgeConversation([local,saved],sent,saved);
 assert.equal(next.length,1);assert.equal(next[0].id,'fork');assert.equal(next[0].pending,true);
 assert.equal(next[0].revision,2);assert.equal(next[0].messages[1].text,'second');
 assert.equal(mergeRemoteConversations(next,[saved])[0].messages.length,2);
});

test('a fork acknowledgment keeps the other device original visible',()=>{
 const original={...sent,revision:3,pending:false};
 const saved={...sent,id:'fork',revision:1,pending:false};
 const next=acknowledgeConversation([sent],sent,saved,[original,saved]);
 assert.deepEqual(new Set(next.map(c=>c.id)),new Set(['one','fork']));
 assert.equal(next.find(c=>c.id==='one')?.revision,3);
});
