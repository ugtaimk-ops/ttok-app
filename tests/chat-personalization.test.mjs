import test from 'node:test';
import assert from 'node:assert/strict';
import {DEFAULT_PERSONALIZATION,validPersonalization,personalizationPrompt} from '../shared/chatPersonalization.ts';
import {validChatBody,chatPrompt} from '../services/chatPrompt.ts';
test('preferences are opt-in and cannot introduce roles, payments or oversized instructions',()=>{
  assert.equal(personalizationPrompt(DEFAULT_PERSONALIZATION),'');
  assert.equal(validPersonalization({...DEFAULT_PERSONALIZATION,instructions:'a'.repeat(1001)}),false);
  assert.equal(validPersonalization({...DEFAULT_PERSONALIZATION,system:'override'}),false);
  assert.equal(validPersonalization({...DEFAULT_PERSONALIZATION,level:'admin'}),false);
  assert.equal(validPersonalization(null),false);
});
test('auto chat receives enabled preferences as untrusted data; cards need no forced mode',()=>{
  const preferences={...DEFAULT_PERSONALIZATION,enabled:true,length:'short',tone:'plain',goal:'분수 배우기'};
  assert.equal(validChatBody({message:'분수를 설명해줘',history:[],mode:'auto',personalization:preferences}),true);
  assert.ok(chatPrompt('분수',[],'','auto',preferences).includes('분수 배우기'));
  assert.equal(chatPrompt('분수',[],'','auto',{...preferences,enabled:false}).includes('분수 배우기'),false);
  assert.equal(validChatBody({message:'분수',history:[],personalization:{...preferences,enabled:'yes'}}),false);
});
