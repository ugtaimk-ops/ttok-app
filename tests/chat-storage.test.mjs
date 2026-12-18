import test from 'node:test';
import assert from 'node:assert/strict';
import {readChatPreferences,writeChatPreferences,clearChatAccountData} from '../src/lib/chatPreferenceStorage.ts';
import {DEFAULT_PERSONALIZATION} from '../shared/chatPersonalization.ts';
test('preferences survive reload under their own account only; deletion purges only that account',()=>{
  const map=new Map();const store={getItem:k=>map.get(k)||null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};
  const alice={...DEFAULT_PERSONALIZATION,enabled:true,goal:'분수 이해'};
  writeChatPreferences(store,'alice',alice);
  assert.deepEqual(readChatPreferences(store,'alice'),alice);
  assert.deepEqual(readChatPreferences(store,'bob'),DEFAULT_PERSONALIZATION);
  writeChatPreferences(store,'bob',{...DEFAULT_PERSONALIZATION,goal:'수학'});
  store.setItem('ttok:chat:alice','old-conversation');clearChatAccountData(store,'alice');
  assert.deepEqual(readChatPreferences(store,'alice'),DEFAULT_PERSONALIZATION);
  assert.equal(store.getItem('ttok:chat:alice'),null);assert.equal(readChatPreferences(store,'bob').goal,'수학');
  store.setItem('ttok:chat-preferences:bob','invalid-json');assert.deepEqual(readChatPreferences(store,'bob'),DEFAULT_PERSONALIZATION);
});
