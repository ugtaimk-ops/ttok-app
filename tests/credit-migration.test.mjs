import test from 'node:test';
import assert from 'node:assert/strict';
import {PLAN_CREDITS,creditPlans,purchasableCreditProducts} from '../shared/creditPlans.ts';
import {emptyCreditState,grantFreeDay,grantPaidPeriod,priceGeminiUsage,reserveCredits,settleCredits,creditBalance} from '../services/creditPolicy.ts';
import {verifiedCreditPeriods} from '../services/creditStore.ts';
import {creditRequestHistoryItem} from '../services/creditRoutes.ts';
const now=Date.parse('2026-11-28T00:00:00Z');
test('target price and grant matrix has exactly Free, Basic, Pro, Max',()=>{
  assert.deepEqual(PLAN_CREDITS,{free:1000,basic:50000,pro:120000,max:300000});
  assert.deepEqual(creditPlans.map(p=>[p.name,p.price]),[['AI Basic',1900],['똑 Pro',3900],['똑 Max',9900]]);
});
test('existing grants remain untouched until a genuinely new period',()=>{
  const old=grantFreeDay(emptyCreditState(),now);old.grants[0].granted=500;old.grants[0].remaining=123;
  assert.equal(grantFreeDay(old,now),old);assert.equal(creditBalance(old,now),123);
  assert.equal(creditBalance(grantFreeDay(old,now+86400000),now+86400000),1000);
  const input={plan:'basic',verifiedPeriodId:'old',startsAt:now-1000,expiresAt:now+86400000};
  const paid=grantPaidPeriod(emptyCreditState(),input);paid.grants[0].granted=30000;paid.grants[0].remaining=50;
  assert.equal(grantPaidPeriod(paid,input),paid);
  const renewal=grantPaidPeriod(paid,{...input,verifiedPeriodId:'renewed',startsAt:now+86400000,expiresAt:now+2*86400000});
  assert.equal(creditBalance(renewal,now+86400000),50000);
});
test('Plus can never be listed for a new purchase even if server mapping mistakenly includes it',()=>{
  assert.deepEqual(purchasableCreditProducts({ttok_ai_plus_monthly:'pro',good:'max',other:'plus'}),{good:'max'});
  const active={purchase_date:'2026-11-01',expires_date:'2026-12-01',store:'play_store'};
  const result=verifiedCreditPeriods({subscriptions:{ttok_ai_plus_monthly:active}},{ttok_ai_plus_monthly:'pro'},now);
  assert.equal(result.legacy,true);assert.equal(result.migrationRequired,true);assert.equal(result.periods.length,0);
});
test('zero actual cost refunds the entire reservation instead of inventing a credit fee',()=>{
  const priced=priceGeminiUsage({promptTokenCount:0,candidatesTokenCount:0},{inputUsdPerMillion:0,outputUsdPerMillion:0,cachedInputUsdPerMillion:0});
  assert.equal(priced.credits,0);
  const state=reserveCredits(grantFreeDay(emptyCreditState(),now),'zero_cost_request_id',20,now).state;
  assert.equal(creditBalance(settleCredits(state,'zero_cost_request_id',0,now),now),1000);
});
test('entitlement-only Plus accounts are marked for migration, not silently converted',()=>{
  const result=verifiedCreditPeriods({entitlements:{addon:{expires_date:'2026-12-01',product_identifier:'ttok_ai_plus_monthly'}}},{},now);
  assert.equal(result.legacy,true);assert.equal(result.migrationRequired,true);
});
test('history displays only credits actually debited, excluding app-covered overage',()=>{
  const row=creditRequestHistoryItem('test',{updatedAt:now,hold:{status:'settled',actual:1000,uncovered:75}});
  assert.equal(row.credits,925);
  assert.equal(creditRequestHistoryItem('test',{hold:{status:'released',reserved:200}}).credits,0);
});
