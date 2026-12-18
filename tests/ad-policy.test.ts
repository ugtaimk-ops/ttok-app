import {test} from 'node:test';
import assert from 'node:assert/strict';
import {AD_POLICY,appOpenAllowed} from '../shared/adPolicy';
import {rewardExpiry} from '../services/adCreditStore';
import {freeDayPeriod,emptyCreditState,grantFreeDay,creditBalance} from '../services/creditPolicy';
const now=Date.parse('2026-11-28T15:00:00Z');
const eligible={plan:'free' as const,verified:true,eligible:true,firstLaunch:false,loading:true,timerRunning:false,lastShownAt:now-1800000,now};
test('only Free/Basic allow app-open; paid Pro/Max never do',()=>{for(const plan of ['free','basic','pro','max','legacy'] as const)assert.equal(appOpenAllowed({...eligible,plan}),plan==='free'||plan==='basic');});
test('first launch, timer, no consent, outside loading and short intervals suppress ads',()=>{
  for(const patch of [{firstLaunch:true},{timerRunning:true},{verified:false},{eligible:false},{loading:false},{lastShownAt:now-1799999}])assert.equal(appOpenAllowed({...eligible,...patch}),false);
  assert.equal(appOpenAllowed(eligible),true);assert.equal(appOpenAllowed({...eligible,lastShownAt:now+1}),false);
});
test('reward policy is 200 x 10 and KST reset crosses midnight exactly',()=>{
  assert.equal(AD_POLICY.rewardCredits*AD_POLICY.dailyRewardLimit,2000);
  assert.notEqual(freeDayPeriod(now-1).id,freeDayPeriod(now).id);
  assert.equal(freeDayPeriod(now-1).expiresAt,now);
  assert.throws(()=>rewardExpiry(now,undefined));assert.equal(rewardExpiry(now,'30-days'),now+30*86400000);
  assert.equal(rewardExpiry(now,'never'),Number.MAX_SAFE_INTEGER);
});
test('ad credits do not prevent the daily free grant or change base allowance',()=>{
  const state=emptyCreditState();state.grants.push({id:'ad:fixture',source:'ad',plan:'free',granted:200,remaining:200,startsAt:now,expiresAt:now+86400000});
  assert.equal(creditBalance(grantFreeDay(state,now),now),1200);
});
