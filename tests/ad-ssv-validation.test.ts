import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,sign} from 'node:crypto';
import {validatedAdMobReward,isAdMobSetupVerification,verifyAdMobSetupCallback} from '../services/adRewardService';
import {ADMOB_SSV_SETUP_DATA} from '../shared/adPolicy';
const unit='ca-app-pub-3940256099942544/5224354917',now=Date.now();
const {privateKey,publicKey}=generateKeyPairSync('ec',{namedCurve:'prime256v1'});
const keys=new Map([['7',String(publicKey.export({type:'spki',format:'pem'}))]]);
function signed(patch:Record<string,string>={},extra=''){
 const query=new URLSearchParams({ad_unit:'5224354917',custom_data:'A'.repeat(32),reward_amount:'200',reward_item:'ai_credit',timestamp:String(now),transaction_id:'test_transaction_00000001',...patch}).toString()+extra;
 return query+'&signature='+sign('sha256',Buffer.from(query),privateKey).toString('base64url')+'&key_id=7';
}
test('SSV numeric and SDK units resolve to the configured SDK ID',()=>{
 assert.equal(validatedAdMobReward(signed(),keys,[unit],now).unit,unit);
 assert.equal(validatedAdMobReward(signed({ad_unit:unit}),keys,[unit],now).unit,unit);
});

test('console setup checks still require valid signature, configured unit and explicit no-reward marker',()=>{
 assert.equal(ADMOB_SSV_SETUP_DATA.length,32);
 const raw=signed({custom_data:ADMOB_SSV_SETUP_DATA});
 assert.equal(isAdMobSetupVerification(validatedAdMobReward(raw,keys,[unit],now)),true);
 assert.equal(isAdMobSetupVerification(validatedAdMobReward(signed(),keys,[unit],now)),false);
 assert.equal(isAdMobSetupVerification(validatedAdMobReward(signed({custom_data:ADMOB_SSV_SETUP_DATA,reward_amount:'1'}),keys,[unit],now)),false);
 assert.throws(()=>validatedAdMobReward(raw.replace('reward_amount=200','reward_amount=201'),keys,[unit],now));
 assert.throws(()=>validatedAdMobReward(raw,keys,[],now));
});
test('SSV rejects bad signatures, units, duplicate claims, reward, timestamps, and nonce',()=>{
 for(const raw of [signed().replace('reward_amount=200','reward_amount=400'),signed({ad_unit:'0000000000'}),signed({},'&ad_unit=5224354917'),signed({reward_amount:'500'}),signed({timestamp:String(now-8*86400000)}),signed({custom_data:'invalid'}),signed().replace('key_id=7','key_id=8')])
  assert.throws(()=>validatedAdMobReward(raw,keys,[unit],now));
});

test('signed console sample claims only verify connectivity and never satisfy real payout validation',()=>{
 const raw=signed({custom_data:ADMOB_SSV_SETUP_DATA,ad_unit:'sample-unit',reward_item:'sample-item',reward_amount:'10',transaction_id:'sample'});
 assert.equal(verifyAdMobSetupCallback(raw,keys,now),true);
 assert.throws(()=>validatedAdMobReward(raw,keys,[unit],now));
 assert.equal(verifyAdMobSetupCallback(signed(),keys,now),false);
 assert.throws(()=>verifyAdMobSetupCallback(raw.replace('reward_amount=10','reward_amount=11'),keys,now));
 assert.throws(()=>verifyAdMobSetupCallback(signed({custom_data:ADMOB_SSV_SETUP_DATA,timestamp:String(now-8*86400000)}),keys,now));
 assert.equal(verifyAdMobSetupCallback(signed({custom_data:ADMOB_SSV_SETUP_DATA},'&custom_data=other'),keys,now),false);
});
