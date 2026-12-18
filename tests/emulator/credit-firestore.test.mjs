import {before,after,test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {initializeApp,deleteApp} from 'firebase-admin/app';
import {getFirestore as adminFirestore} from 'firebase-admin/firestore';
import {runCreditTransaction} from '../../services/creditLedger.ts';
import {issueAdCreditSession,applyAdCreditReward,adCreditStatus} from '../../services/adCreditStore.ts';
const require=createRequire(new URL('../../../ddok-shared/security/package.json',import.meta.url));
const {initializeTestEnvironment,assertFails,assertSucceeds}=require('@firebase/rules-unit-testing');
const {getFirestore,connectFirestoreEmulator,doc,setDoc,getDoc}=require('firebase/firestore');
const project='demo-ddok-shared',database='ai-studio-22fbd27c-5516-4028-bd17-a6d4ba99710b';
let app,db,env;
const now=Date.parse('2026-11-28T00:00:00Z');
const free={legacy:false,periods:[]};
before(async()=>{
  if(process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8089')throw Error('Emulator-only test refuses to run against any other host');
  app=initializeApp({projectId:project},'credit-tests');db=adminFirestore(app,database);
  env=await initializeTestEnvironment({projectId:project,firestore:{host:'127.0.0.1',port:8089}});
});
after(async()=>{await env?.cleanup();if(app)await deleteApp(app);});
async function user(uid){await db.doc(`users/${uid}`).set({name:'Fixture'});}
test('real Firestore transaction prevents two devices overspending the same wallet',async()=>{
  const uid='credit-concurrent';await user(uid);
  const calls=await Promise.allSettled(['request_device_one','request_device_two'].map(id=>runCreditTransaction(db,uid,'reserve',free,id,600,undefined,()=>now)));
  assert.equal(calls.filter(c=>c.status==='fulfilled').length,1);
  assert.equal(calls.filter(c=>c.status==='rejected'&&c.reason.code==='INSUFFICIENT_CREDITS').length,1);
  assert.equal((await db.doc(`users/${uid}/aiWallet/main`).get()).data().totalAvailable,400);
});
test('same request is charged once across devices; a failure refunds exactly once',async()=>{
  const uid='credit-idempotent',id='same_request_two_devices';await user(uid);
  const calls=await Promise.allSettled([1,2].map(()=>runCreditTransaction(db,uid,'reserve',free,id,150,undefined,()=>now)));
  assert.equal(calls.filter(c=>c.status==='fulfilled').length,1);
  assert.equal(calls.filter(c=>c.status==='rejected'&&c.reason.status===409).length,1);
  await runCreditTransaction(db,uid,'release',null,id,0,undefined,()=>now);
  await runCreditTransaction(db,uid,'release',null,id,0,undefined,()=>now);
  assert.equal((await db.doc(`users/${uid}/aiWallet/main`).get()).data().totalAvailable,1000);
});
test('settlement records actual model usage and survives reconnect/status reads',async()=>{
  const uid='credit-settled',id='settled_request_real_db';await user(uid);
  await runCreditTransaction(db,uid,'reserve',free,id,200,undefined,()=>now);
  await runCreditTransaction(db,uid,'settle',null,id,33,{model:'mock-model',feature:'study',estimatedUsd:0.00033,inputTokens:100,outputTokens:20,thinkingTokens:0,cachedTokens:0},()=>now);
  assert.equal((await runCreditTransaction(db,uid,'status',free,'',0,undefined,()=>now)).balance,967);
  assert.equal((await db.doc(`users/${uid}/aiRequests/${id}`).get()).data().usage.model,'mock-model');
});
test('legacy migration flags never delete the wallet or alter existing premium access',async()=>{
  const uid='credit-legacy';await user(uid);await db.doc(`users/${uid}`).update({isPremium:true});
  await db.doc(`users/${uid}/aiWallet/main`).set({grants:[],totalAvailable:1234});
  const status=await runCreditTransaction(db,uid,'status',{legacy:true,periods:[],migrationRequired:true},'',0,undefined,()=>now);
  assert.equal(status.legacy,true);
  assert.equal((await db.doc(`users/${uid}`).get()).data().isPremium,true);
  assert.equal((await db.doc(`users/${uid}/aiWallet/main`).get()).data().totalAvailable,1234);
  assert.equal((await db.doc(`users/${uid}/monetization/creditMigration`).get()).data().required,true);
});
test('late subscription responses cannot destroy a newer paid grant',async()=>{
  const uid='credit-stale';await user(uid);
  const period={plan:'pro',id:'verified_period',startsAt:now-100,expiresAt:now+86400000};
  await runCreditTransaction(db,uid,'status',{legacy:false,periods:[period],verificationStartedAt:now},'',0,undefined,()=>now);
  await assert.rejects(runCreditTransaction(db,uid,'status',{legacy:false,periods:[],verificationStartedAt:now-1},'',0,undefined,()=>now),e=>e.code==='SUBSCRIPTION_STATE_CHANGED');
  assert.equal((await db.doc(`users/${uid}/aiWallet/main`).get()).data().totalAvailable,120000);
  // A newer verified revocation suspends access but keeps the accounting record.
  await runCreditTransaction(db,uid,'status',{legacy:false,periods:[],verificationStartedAt:now+1},'',0,undefined,()=>now+1);
  const suspended=(await db.doc(`users/${uid}/aiWallet/main`).get()).data().grants.find(g=>g.plan==='pro');
  assert.equal(suspended.remaining,120000);assert.equal(suspended.suspended,true);
  const restored=await runCreditTransaction(db,uid,'status',{legacy:false,periods:[period],verificationStartedAt:now+2},'',0,undefined,()=>now+2);
  assert.equal(restored.balance,120000);
});
test('security rules deny client wallet/request/grant writes and other user access',async()=>{
  const uid='credit-rules';await user(uid);
  const ctx=env.authenticatedContext(uid,{email_verified:true});
  const client=getFirestore(ctx.firestore().app,database);connectFirestoreEmulator(client,'127.0.0.1',8089,{mockUserToken:{sub:uid,email_verified:true,firebase:{sign_in_provider:'password'}}});
  await assertSucceeds(getDoc(doc(client,`users/${uid}`)));
  for(const path of [`users/${uid}/aiWallet/main`,`users/${uid}/aiRequests/fake`,`users/${uid}/aiGrants/fake`,`users/${uid}/adRewardDaily/fake`,`users/${uid}/adRewardState/pending`])await assertFails(setDoc(doc(client,path),{totalAvailable:999999}));
  await assertFails(getDoc(doc(client,'users/credit-settled/aiWallet/main')));
  await assertFails(setDoc(doc(client,`users/${uid}`),{isPremium:true},{merge:true}));
});
test('signed callback transaction is idempotent and separate from base balance across plan changes',async()=>{
  const uid='ad-idempotent';await user(uid);await runCreditTransaction(db,uid,'status',free,'',0,undefined,()=>now);
  const nonce=await issueAdCreditSession(db,uid,'unit',now),input={txId:'test_ad_transaction_once',nonce,unit:'unit',timestamp:now+1000};
  const results=await Promise.all([1,2].map(()=>applyAdCreditReward(db,input,'30-days',now+1000)));
  assert.equal(results.filter(r=>r==='granted').length,1);assert.equal(results.filter(r=>r==='duplicate').length,1);
  const state=await adCreditStatus(db,uid,now+1000);assert.equal(state.balance,1200);assert.equal(state.rewardBalance,200);assert.equal(state.rewardsRemaining,9);
  const period={plan:'pro',id:'ad_plan_period',startsAt:now,expiresAt:now+86400000};
  const upgraded=await runCreditTransaction(db,uid,'status',{legacy:false,periods:[period]},'',0,undefined,()=>now+2000);assert.equal(upgraded.balance,120200);
  const expired=await runCreditTransaction(db,uid,'status',free,'',0,undefined,()=>now+86400001);assert.equal(expired.balance,1200);
});
test('all plans have 10 server rewards/day; pending sessions are exclusive and KST resets',async()=>{
  const uid='ad-cap';await user(uid);
  const pending=await Promise.allSettled([1,2].map(()=>issueAdCreditSession(db,uid,'unit',now)));
  assert.equal(pending.filter(r=>r.status==='fulfilled').length,1);
  const nonce=pending.find(r=>r.status==='fulfilled').value;
  await applyAdCreditReward(db,{txId:'cap_first',nonce,unit:'unit',timestamp:now+1},'30-days',now+1);
  for(let n=1;n<10;n++){const t=now+n*1000;const nonce=await issueAdCreditSession(db,uid,'unit',t);await applyAdCreditReward(db,{txId:`cap_${n}`,nonce,unit:'unit',timestamp:t+1},'30-days',t+1);}
  await assert.rejects(issueAdCreditSession(db,uid,'unit',now+11000),e=>e.code==='AD_DAILY_LIMIT');
  const s=await adCreditStatus(db,uid,now+11000);assert.equal(s.rewardBalance,2000);assert.equal(s.rewardsRemaining,0);
  assert.equal((await adCreditStatus(db,uid,now+86400000)).rewardsRemaining,10);
});
test('expired, wrong-unit and foreign-session callbacks do not grant',async()=>{
  const uid='ad-invalid';await user(uid);const nonce=await issueAdCreditSession(db,uid,'unit',now);
  await assert.rejects(applyAdCreditReward(db,{txId:'invalid_unit',nonce,unit:'other',timestamp:now+1},'30-days',now+1));
  await assert.rejects(applyAdCreditReward(db,{txId:'expired_view',nonce,unit:'unit',timestamp:now+600001},'30-days',now+600001));
  assert.equal((await adCreditStatus(db,uid,now)).rewardBalance,0);
});

test('chat history synchronizes across clients and rejects other accounts or invalid fields',async()=>{
  const {uploadConversation}=await import('../../src/lib/chatHistoryCloud.ts');
  const uid='chat-sync-test';
  const {initializeApp:initializeClient,deleteApp:deleteClient}=await import('firebase/app');
  const {getFirestore,connectFirestoreEmulator,doc,getDoc,setDoc}=await import('firebase/firestore');
  const apps=[];
  const client=token=>{
    const app=initializeClient({projectId:project},'chat-'+crypto.randomUUID());apps.push(app);
    const firestore=getFirestore(app,database);
    connectFirestoreEmulator(firestore,'127.0.0.1',8089,{mockUserToken:{sub:token,email_verified:true,firebase:{sign_in_provider:'password'}}});
    return firestore;
  };
  const first=client(uid),second=client(uid),outsider=client('chat-outsider');
  try {
  const original={id:'thread1',title:'시험 준비',updatedAt:1,messages:[{role:'user',text:'과학 공부'}]};
  const saved=await uploadConversation(first,uid,original);
  const remote=await getDoc(doc(second,'users',uid,'chatConversations',saved.id));
  assert.equal(remote.data().messages[0].text,'과학 공부');
  await assertFails(getDoc(doc(outsider,'users',uid,'chatConversations',saved.id)));
  await assertFails(setDoc(doc(outsider,'users',uid,'chatConversations','forged'),{...remote.data()}));
  await assertFails(setDoc(doc(first,'users',uid,'chatConversations','bad'),{...remote.data(),messages:[{role:'system',text:'forged'}]}));
  const edited=await uploadConversation(second,uid,{...saved,updatedAt:2,messages:[...saved.messages,{role:'assistant',text:'설명'}]});
  const fork=await uploadConversation(first,uid,{...saved,updatedAt:3,messages:[...saved.messages,{role:'assistant',text:'다른 설명'}]});
  assert.notEqual(fork.id,edited.id);
  assert.equal((await getDoc(doc(first,'users',uid,'chatConversations',edited.id))).data().messages[1].text,'설명');
  await uploadConversation(second,uid,{...edited,deleted:true,messages:[],updatedAt:4});
  assert.equal((await getDoc(doc(first,'users',uid,'chatConversations',edited.id))).data().deleted,true);
  const stale=await uploadConversation(first,uid,saved);
  assert.equal(stale.deleted,true);
  const recovered=await uploadConversation(first,uid,{...edited,pending:true,updatedAt:5,messages:[...edited.messages,{role:'user',text:'새 질문'}]});
  assert.notEqual(recovered.id,edited.id);assert.equal(recovered.messages.at(-1).text,'새 질문');
  assert.equal((await getDoc(doc(first,'users',uid,'chatConversations',edited.id))).data().deleted,true);
  const repeated=await uploadConversation(second,uid,{...recovered,pending:true});
  assert.equal(repeated.id,recovered.id);assert.equal(repeated.revision,recovered.revision);
  const changed=await uploadConversation(second,uid,{...fork,updatedAt:6,messages:[{role:'user',text:'다른 기기 수정'}]});
  const deletion=await uploadConversation(first,uid,{...fork,pending:true,deleted:true,updatedAt:7,messages:[]});
  assert.equal(deletion.deleted,true);assert.equal(deletion.id,fork.id);assert.equal(deletion.revision,changed.revision+1);

  } finally {await Promise.all(apps.map(deleteClient));}
});

test('durable settlement intent repairs after a restart and concurrent recovery settles once',async()=>{
  const {recoverCreditReservations}=await import('../../services/creditLedger.ts');
  const uid='recovery-measured',id='recovery_measured_request';await user(uid);
  const usage={model:'measured-model',feature:'study',estimatedUsd:0.00033,inputTokens:100,outputTokens:20,thinkingTokens:0,cachedTokens:0};
  await runCreditTransaction(db,uid,'reserve',free,id,200,undefined,()=>now);
  await runCreditTransaction(db,uid,'prepare',null,id,33,usage,()=>now+1);
  assert.equal((await db.doc('users/'+uid+'/aiWallet/main').get()).data().totalAvailable,800);
  const restarted=initializeApp({projectId:project},'recovery-restarted');
  try{
    const fresh=adminFirestore(restarted,database);
    await Promise.all([recoverCreditReservations(fresh,uid,()=>now+1000),recoverCreditReservations(db,uid,()=>now+1000)]);
    assert.equal((await fresh.doc('users/'+uid+'/aiWallet/main').get()).data().totalAvailable,967);
    assert.equal((await fresh.doc('users/'+uid+'/aiRequests/'+id).get()).data().hold.status,'settled');
    await recoverCreditReservations(fresh,uid,()=>now+1001);
    assert.equal((await fresh.doc('users/'+uid+'/aiWallet/main').get()).data().totalAvailable,967);
  }finally{await deleteApp(restarted);}
});
test('missing usage or crashed worker reservation is refunded only after its lease and never twice',async()=>{
  const {recoverCreditReservations,CREDIT_RESERVATION_TTL_MS}=await import('../../services/creditLedger.ts');
  const uid='recovery-no-usage',id='recovery_no_usage_request';await user(uid);
  await runCreditTransaction(db,uid,'reserve',free,id,200,undefined,()=>now);
  await recoverCreditReservations(db,uid,()=>now+CREDIT_RESERVATION_TTL_MS-1);
  assert.equal((await db.doc('users/'+uid+'/aiWallet/main').get()).data().totalAvailable,800);
  await recoverCreditReservations(db,uid,()=>now+CREDIT_RESERVATION_TTL_MS+1);
  await recoverCreditReservations(db,uid,()=>now+CREDIT_RESERVATION_TTL_MS+2);
  assert.equal((await db.doc('users/'+uid+'/aiWallet/main').get()).data().totalAvailable,1000);
  assert.equal((await db.doc('users/'+uid+'/aiRequests/'+id).get()).data().hold.status,'released');
  await assert.rejects(runCreditTransaction(db,uid,'settle',null,id,33,undefined,()=>now+CREDIT_RESERVATION_TTL_MS+3),e=>e.code==='CREDIT_RESERVATION_CLOSED');
});
test('signed numeric-unit SSV callback grants 200 in the emulator and duplicate cannot grant again',async()=>{
  const {generateKeyPairSync,sign}=await import('node:crypto');
  const {validatedAdMobReward}=await import('../../services/adRewardService.ts');
  const uid='ad-signed-callback',unit='ca-app-pub-3940256099942544/5224354917';await user(uid);
  const nonce=await issueAdCreditSession(db,uid,unit,now);
  const {privateKey,publicKey}=generateKeyPairSync('ec',{namedCurve:'prime256v1'});
  const query=new URLSearchParams({ad_unit:'5224354917',custom_data:nonce,reward_amount:'200',reward_item:'ai_credit',timestamp:String(now+100),transaction_id:'signed_test_transaction_0001'}).toString();
  const signature=sign('sha256',Buffer.from(query),privateKey).toString('base64url');
  const raw=query+'&signature='+signature+'&key_id=99';
  const keys=new Map([['99',publicKey.export({type:'spki',format:'pem'})]]);
  const verified=validatedAdMobReward(raw,keys,[unit],now+100);
  assert.equal(verified.unit,unit);
  const {params,...input}=verified;
  assert.equal(await applyAdCreditReward(db,input,'30-days',now+100),'granted');
  assert.equal(await applyAdCreditReward(db,input,'30-days',now+101),'duplicate');
  assert.equal((await adCreditStatus(db,uid,now+101)).rewardBalance,200);
  assert.throws(()=>validatedAdMobReward(raw.replace('reward_amount=200','reward_amount=400'),keys,[unit],now+100));
});

test('non-expiring reward survives later days and months while daily watch allowance resets',async()=>{
  const uid='ad-never-expires',unit='ca-app-pub-3940256099942544/5224354917';await user(uid);
  const nonce=await issueAdCreditSession(db,uid,unit,now);
  const input={txId:'never_expiring_reward_0001',nonce,unit,timestamp:now+100};
  assert.equal(await applyAdCreditReward(db,input,'never',now+100),'granted');
  const later=await adCreditStatus(db,uid,now+90*86400000);
  assert.equal(later.rewardBalance,200);assert.equal(later.rewardsRemaining,10);
  assert.equal(await applyAdCreditReward(db,input,'never',now+90*86400000),'duplicate');
  assert.equal((await adCreditStatus(db,uid,now+90*86400000)).rewardBalance,200);
  const nonce2=await issueAdCreditSession(db,uid,unit,now+90*86400000);
  assert.equal(await applyAdCreditReward(db,{txId:'never_expiring_reward_0002',nonce:nonce2,unit,timestamp:now+90*86400000+100},'never',now+90*86400000+100),'granted');
  const wallet=(await db.doc(`users/${uid}/aiWallet/main`).get()).data();
  assert.equal(wallet.grants.length,1);assert.equal(wallet.totalAvailable,400);
  assert.equal((await db.collection(`users/${uid}/aiGrants`).get()).size,2);
});
