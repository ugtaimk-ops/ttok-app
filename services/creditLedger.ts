import { CREDIT_POLICY_VERSION } from '../shared/creditPlans';
import { creditBalance, emptyCreditState, grantFreeDay, grantPaidPeriod, reserveCredits, releaseCredits, settleCredits, type CreditState } from './creditPolicy';
export type VerifiedPeriod = {plan:'basic'|'pro'|'max';id:string;startsAt:number;expiresAt:number;renews?:boolean};
export const CREDIT_RESERVATION_TTL_MS=15*60_000;
export type CreditUsage = {model:string;feature:string;estimatedUsd:number;inputTokens:number;outputTokens:number;thinkingTokens:number;cachedTokens:number};
export type CreditSubscription = {periods:VerifiedPeriod[];legacy:boolean;migrationRequired?:boolean;verificationStartedAt?:number};
export async function runCreditTransaction(db:any, uid:string, operation:'status'|'reserve'|'settle'|'release'|'prepare'|'recover',
  subscription:CreditSubscription|null, requestId='', amount=0, usage?:CreditUsage, clock=Date.now) {
  const user=db.collection('users').doc(uid), wallet=user.collection('aiWallet').doc('main');
  const request=user.collection('aiRequests').doc(requestId || '_status');
  return db.runTransaction(async(tx:any)=>{
    const deleted=await tx.get(db.collection('deletedAccounts').doc(uid));
    const profile=await tx.get(user), snapshot=await tx.get(wallet);
    const marker=operation==='status'?null:await tx.get(request);
    if(deleted.exists || !profile.exists) throw Error('Account unavailable');
    if(subscription?.legacy) {
      if(subscription.migrationRequired) tx.set(user.collection('monetization').doc('creditMigration'),
        {required:true,reason:'legacy_plus',checkedAt:clock(),policyVersion:CREDIT_POLICY_VERSION},{merge:true});
      // Preserve wallet, subscription and old entitlements. No automatic conversion.
      return {legacy:true as const,migrationRequired:!!subscription.migrationRequired};
    }
    const now=clock();
    const verificationStartedAt=subscription?.verificationStartedAt ?? now;
    const fingerprint=JSON.stringify((subscription?.periods||[]).map(p=>[p.id,p.plan,p.expiresAt,p.renews!==false]).sort());
    const saved=snapshot.data() || {};
    if(subscription && (saved.verificationStartedAt>verificationStartedAt ||
      (saved.verificationStartedAt===verificationStartedAt && saved.subscriptionFingerprint && saved.subscriptionFingerprint!==fingerprint)))
      throw Object.assign(Error('구독 상태가 갱신됐어요. 다시 확인해 주세요.'),{status:409,code:'SUBSCRIPTION_STATE_CHANGED'});
    let state:CreditState={...emptyCreditState(),grants:(snapshot.data()?.grants || []).filter((g:any)=>g.source!=='ad'||g.expiresAt>now)};
    const previousIds=new Set(state.grants.map(g=>g.id));
    for(const period of subscription?.periods || []) state=grantPaidPeriod(state,{plan:period.plan,verifiedPeriodId:period.id,startsAt:period.startsAt,expiresAt:period.expiresAt});
    if(subscription) {
      const valid=new Set(subscription.periods.map(p=>`${p.plan}:${p.id}`));
      state.grants=state.grants.filter(g=>g.plan!=='free' || g.expiresAt>now);
      for(const grant of state.grants) if(grant.source!=='ad'&&grant.plan!=='free') grant.suspended=!valid.has(grant.id);
      if(!subscription.periods.length) state=grantFreeDay(state,now);
      else state.grants=state.grants.filter(g=>g.source==='ad'||g.plan!=='free');
    }
    if(marker?.exists) state.holds[requestId]=marker.data().hold;
    let resolution=marker?.data()?.resolution;
    const hold=state.holds[requestId];
    if(operation==='prepare'){
      if(hold?.status!=='reserved'||hold.createdAt+CREDIT_RESERVATION_TTL_MS<=now)
        throw Object.assign(Error('Reservation is no longer active'),{code:'CREDIT_RESERVATION_CLOSED'});
      if(!validCreditResolution(amount,usage))throw Error('Invalid measured credit usage');
      if(resolution&&(resolution.amount!==amount||JSON.stringify(resolution.usage)!==JSON.stringify(usage)))throw Error('Settlement intent mismatch');
      resolution={amount,usage,recordedAt:now};
    }
    if(operation==='recover'&&hold?.status==='reserved'){
      if(resolution&&validCreditResolution(resolution.amount,resolution.usage)){
        amount=resolution.amount;usage=resolution.usage;
        state=settleCredits(state,requestId,amount,now);
      }else if(hold.createdAt+CREDIT_RESERVATION_TTL_MS<=now)state=releaseCredits(state,requestId,now);
    }
    if(operation==='settle'&&resolution&&amount!==resolution.amount)throw Error('Settlement intent mismatch');
    if(operation==='settle'&&hold?.status==='released')
      throw Object.assign(Error('Reservation was released'),{code:'CREDIT_RESERVATION_CLOSED'});
    if(operation==='reserve') {
      if(marker?.exists) throw Object.assign(Error('이미 처리 중이거나 완료된 요청이에요.'),{status:409,code:'DUPLICATE_AI_REQUEST'});
      const result=reserveCredits(state,requestId,amount,now);
      if(!result.ok) throw Object.assign(Error('사용 가능한 AI 크레딧이 부족해요.'),{status:403,code:'INSUFFICIENT_CREDITS'});
      state=result.state;
    } else if(operation==='settle') state=settleCredits(state,requestId,amount,now);
    else if(operation==='release') state=releaseCredits(state,requestId,now);
    const active=state.grants.filter(g=>g.startsAt<=now&&g.expiresAt>now&&!g.suspended);
    const paid=subscription?.periods || [];
    const candidates=paid.length?paid.filter(p=>p.renews!==false).map(p=>p.expiresAt):active.filter(g=>g.source!=='ad').map(g=>g.expiresAt);
    const balance=creditBalance(state,now);
    tx.set(wallet,{grants:state.grants,totalAvailable:balance,updatedAt:now,schemaVersion:7,policyVersion:CREDIT_POLICY_VERSION,
      ...(subscription?{verificationStartedAt,subscriptionFingerprint:fingerprint}:{verificationStartedAt:saved.verificationStartedAt||0,subscriptionFingerprint:saved.subscriptionFingerprint||''})});
    for(const grant of state.grants) if(!previousIds.has(grant.id)) tx.set(user.collection('aiGrants').doc(grant.id),{...grant,createdAt:now,policyVersion:CREDIT_POLICY_VERSION});
    if(operation!=='status' && state.holds[requestId]) tx.set(request,{
      hold:state.holds[requestId],updatedAt:now,createdAt:state.holds[requestId].createdAt,
      ...(marker?.data()?.usage?{usage:marker.data().usage}:{}),
      ...((operation==='settle'||operation==='recover')&&usage&&marker?.data()?.hold?.status==='reserved'?{usage}:{}),
      ...(resolution?{resolution}:{}),
      ...(operation==='recover'?{recoveredAt:now}:{}),
    });
    return {legacy:false as const,balance,baseBalance:active.filter(g=>g.source!=='ad').reduce((n,g)=>n+g.remaining,0),rewardBalance:active.filter(g=>g.source==='ad').reduce((n,g)=>n+g.remaining,0),plans:paid.map(p=>p.plan),
      expiresAt:active.length?Math.min(...active.map(g=>g.expiresAt)):null,
      nextGrantAt:candidates.length?Math.min(...candidates):null,
      policyVersion:CREDIT_POLICY_VERSION,verification:'verified' as const,migrationRequired:false};
  });
}

export function validCreditResolution(amount:number,usage:CreditUsage|undefined):usage is CreditUsage{
  return Number.isSafeInteger(amount)&&amount>=0&&!!usage
    &&typeof usage.model==='string'&&usage.model.length>0&&usage.model.length<=120
    &&typeof usage.feature==='string'&&usage.feature.length<=80
    &&Number.isFinite(usage.estimatedUsd)&&usage.estimatedUsd>=0
    &&amount===Math.max(0,Math.ceil(usage.estimatedUsd/0.00001-1e-9))
    &&usage.cachedTokens<=usage.inputTokens
    &&['inputTokens','outputTokens','thinkingTokens','cachedTokens'].every(k=>Number.isSafeInteger((usage as any)[k])&&(usage as any)[k]>=0);
}
/** Durable request markers survive restarts. Recovery never calls the model. */
export async function recoverCreditReservations(db:any,uid:string,clock=Date.now){
  const pending=await db.collection('users').doc(uid).collection('aiRequests').where('hold.status','==','reserved').limit(40).get();
  const eligible=pending.docs.filter((d:any)=>d.data().resolution||d.data().hold.createdAt+CREDIT_RESERVATION_TTL_MS<=clock());
  // Bounded parallelism avoids a serial queue blocking an unrelated request.
  for(let i=0;i<eligible.length;i+=4)await Promise.all(eligible.slice(i,i+4).map(async(d:any)=>{
    for(let attempt=0;attempt<3;attempt++){
      try{return await runCreditTransaction(db,uid,'recover',null,d.id,0,undefined,clock);}
      catch(error:any){
        const transient=[4,10,14].includes(error.code)||(error.code===3&&/Transaction is invalid or closed/i.test(error.message||''));
        if(!transient||attempt===2)throw error;
        await new Promise(resolve=>setTimeout(resolve,30*(attempt+1)));
      }
    }
  }));
}
