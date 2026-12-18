import test from 'node:test';
import assert from 'node:assert/strict';
import {readConversations} from '../src/lib/chatHistoryStorage.ts';
import {clearChatAccountData} from '../src/lib/chatPreferenceStorage.ts';
const store=()=>{
  const map=new Map<string,string>();
  return {getItem:(k:string)=>map.get(k)??null,setItem:(k:string,v:string)=>{map.set(k,v);},removeItem:(k:string)=>{map.delete(k);}};
};
test('old chat migrates per account without modifying the original',()=>{
 const s=store();s.setItem('ttok:chat:a',JSON.stringify([{role:'user',text:'수학 질문'},{role:'assistant',text:'설명'}]));
 const result=readConversations(s,'a');
 assert.equal(result[0].title,'수학 질문');assert.equal(result[0].messages.length,2);
 assert.deepEqual(readConversations(s,'b'),[]);assert.deepEqual(readConversations(s,null),[]);
 assert.ok(s.getItem('ttok:chat:a'));
});
test('new conversations restore and deleted history does not re-import old chat',()=>{
 const s=store();
 s.setItem('ttok:chat:a',JSON.stringify([{role:'user',text:'old'}]));
 const entries=[{id:'one',title:'질문',updatedAt:10,messages:[{role:'user',text:'질문'}]}];
 s.setItem('ttok:conversations:a',JSON.stringify(entries));
 assert.deepEqual(readConversations(s,'a'),entries);
 s.setItem('ttok:conversations:a','[]');assert.deepEqual(readConversations(s,'a'),[]);
});
test('malformed history is rejected and account deletion removes new history only for its owner',()=>{
 const s=store();s.setItem('ttok:conversations:a','[{"id":"bad","messages":null}]');
 assert.deepEqual(readConversations(s,'a'),[]);
 s.setItem('ttok:conversations:b','[]');clearChatAccountData(s,'a');
 assert.equal(s.getItem('ttok:conversations:a'),null);assert.equal(s.getItem('ttok:conversations:b'),'[]');
});
