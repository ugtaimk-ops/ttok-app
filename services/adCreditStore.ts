import {createHash,randomBytes} from 'node:crypto';
import {AD_POLICY} from '../shared/adPolicy';
import {creditBalance,emptyCreditState,freeDayPeriod,type CreditState} from './creditPolicy';
const fault=(code:string)=>Object.assign(Error(code),{code});
export function rewardExpiry(now:number,policy:string|undefined){
  if(policy==='never')return Number.MAX_SAFE_INTEGER;
  if(policy==='kst-day')return freeDayPeriod(now).expiresAt;
  if(policy==='30-days')return now+30*86400_000;
  throw fault('REWARD_EXPIRY_NOT_CONFIGURED');
}
export async function adCreditStatus(db:any,uid:string,now=Date.now()){
  const user=db.collection('users').doc(uid),day=freeDayPeriod(now);
  const [profile,deleted,wallet,daily]=await Promise.all([user.get(),db.collection('deletedAccounts').doc(uid).get(),user.collection('aiWallet').doc('main').get(),user.collection('adRewardDaily').doc(day.id).get()]);
  if(!profile.exists||deleted.exists)throw fault('ACCOUNT_UNAVAILABLE');
  const state:CreditState={...emptyCreditState(),grants:wallet.data()?.grants||[]};
  const live=state.grants.filter(g=>g.startsAt<=now&&g.expiresAt>now&&!g.suspended);
  const used=daily.data()?.count||0;
  return {balance:creditBalance(state,now),baseBalance:live.filter(g=>g.source!=='ad').reduce((n,g)=>n+g.remaining,0),rewardBalance:live.filter(g=>g.source==='ad').reduce((n,g)=>n+g.remaining,0),rewardCredits:AD_POLICY.rewardCredits,rewardsRemaining:Math.max(0,AD_POLICY.dailyRewardLimit-used),resetAt:day.expiresAt};
}
export async function issueAdCreditSession(db:any,uid:string,unit:string,now=Date.now()){
  const user=db.collection('users').doc(uid),day=freeDayPeriod(now),nonce=randomBytes(24).toString('base64url');
  return db.runTransaction(async(tx:any)=>{
    const [profile,deleted,daily,pending]=await Promise.all([tx.get(user),tx.get(db.collection('deletedAccounts').doc(uid)),tx.get(user.collection('adRewardDaily').doc(day.id)),tx.get(user.collection('adRewardState').doc('pending'))]);
    if(!profile.exists||deleted.exists)throw fault('ACCOUNT_UNAVAILABLE');
    if((daily.data()?.count||0)>=AD_POLICY.dailyRewardLimit)throw fault('AD_DAILY_LIMIT');
    if(pending.data()?.expiresAt>now)throw fault('AD_ALREADY_PENDING');
    tx.create(db.collection('adRewardSessions').doc(nonce),{uid,unit,createdAt:now,expiresAt:now+AD_POLICY.sessionTtlMs,consumed:false,policy:'credits-v1'});
    tx.set(user.collection('adRewardState').doc('pending'),{nonce,expiresAt:now+AD_POLICY.sessionTtlMs});
    return nonce;
  });
}
/** Input has already passed Google's signature, unit, amount and timestamp checks. */
export async function applyAdCreditReward(db:any,input:{txId:string;nonce:string;unit:string;timestamp:number},expiryPolicy:string|undefined,now=Date.now()){
  const expiresAt=rewardExpiry(input.timestamp,expiryPolicy),hash=createHash('sha256').update(input.txId).digest('hex');
  return db.runTransaction(async(tx:any)=>{
    const receipt=db.collection('adRewardTransactions').doc(hash),session=db.collection('adRewardSessions').doc(input.nonce);
    if((await tx.get(receipt)).exists)return 'duplicate';
    const info=(await tx.get(session)).data();
    if(!info||info.policy!=='credits-v1'||info.consumed||info.unit!==input.unit||input.timestamp<info.createdAt-5000||input.timestamp>info.expiresAt)throw fault('INVALID_AD_SESSION');
    const uid=info.uid,user=db.collection('users').doc(uid),wallet=user.collection('aiWallet').doc('main');
    const day=user.collection('adRewardDaily').doc(freeDayPeriod(input.timestamp).id),pending=user.collection('adRewardState').doc('pending');
    const [profile,deleted,saved,daily,pendingSnap]=await Promise.all([tx.get(user),tx.get(db.collection('deletedAccounts').doc(uid)),tx.get(wallet),tx.get(day),tx.get(pending)]);
    if(!profile.exists||deleted.exists)throw fault('ACCOUNT_UNAVAILABLE');
    const count=daily.data()?.count||0,granted=count<AD_POLICY.dailyRewardLimit;
    tx.create(receipt,{uid,createdAt:now,completedAt:input.timestamp,granted,credits:granted?AD_POLICY.rewardCredits:0,policy:'credits-v1'});
    tx.update(session,{consumed:true,transactionId:hash,granted});
    if(pendingSnap.data()?.nonce===input.nonce)tx.delete(pending);
    if(!granted)return 'daily-cap';
    const grant={id:`ad:${hash}`,source:'ad' as const,plan:'free' as const,granted:AD_POLICY.rewardCredits,remaining:AD_POLICY.rewardCredits,startsAt:input.timestamp,expiresAt};
    const grants=(saved.data()?.grants||[]).filter((g:any)=>g.source!=='ad'||g.expiresAt>now);
    if(expiryPolicy==='never'){
      // A stable bucket keeps reservations valid and avoids an unbounded wallet
      // document. Individual signed payouts are still recorded in aiGrants.
      const id='ad:permanent-v1',bucket=grants.find((g:any)=>g.id===id);
      if(bucket){
        if(bucket.source!=='ad'||bucket.expiresAt!==Number.MAX_SAFE_INTEGER)throw fault('INVALID_AD_BUCKET');
        bucket.granted+=AD_POLICY.rewardCredits;bucket.remaining+=AD_POLICY.rewardCredits;
      }else grants.push({...grant,id});
    }else grants.push(grant);
    const state:CreditState={...emptyCreditState(),grants};
    tx.set(wallet,{...saved.data(),grants:state.grants,totalAvailable:creditBalance(state,now),updatedAt:now},{merge:true});
    tx.create(user.collection('aiGrants').doc(grant.id),{...grant,createdAt:now});
    tx.set(day,{count:count+1,credits:(count+1)*AD_POLICY.rewardCredits,updatedAt:now});
    return 'granted';
  });
}
