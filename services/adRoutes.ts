import type {Request,Response} from 'express';
import {AD_POLICY} from '../shared/adPolicy';
import {getAdminFirestore} from './usageService';
import {creditsEnabled,creditOperation} from './creditStore';
import {adCreditStatus,issueAdCreditSession,rewardExpiry} from './adCreditStore';
const rewardUnit=(platform:unknown)=>platform==='ios'?process.env.ADMOB_REWARDED_AD_UNIT_ID_IOS:process.env.ADMOB_REWARDED_AD_UNIT_ID;
export function adConfigured(platform:unknown='android'){try{rewardExpiry(Date.now(),process.env.AD_REWARD_EXPIRY);const audience=process.env.AD_AUDIENCE_POLICY;return creditsEnabled()&&process.env.AD_CREDITS_ENABLED==='true'&&/^ca-app-pub-\d{16}\/\d{10}$/.test(rewardUnit(platform)||'')&&['general','mixed','children'].includes(audience||'')&&(audience==='general'||process.env.AD_FAMILIES_APPROVED==='true');}catch{return false;}}
export async function adStatus(req:Request,res:Response){
  if(!creditsEnabled())return res.status(404).json({code:'CREDITS_DISABLED'});
  try{
    const uid=(req as any).uid;if(!uid)return res.sendStatus(401);
    const subscription=await creditOperation(uid,'status');
    const state=await adCreditStatus(getAdminFirestore(),uid);
    const plan=subscription.legacy?'legacy':subscription.plans.includes('max')?'max':subscription.plans.includes('pro')?'pro':subscription.plans.includes('basic')?'basic':'free';
    const platform=req.query.platform;
    return res.setHeader('Cache-Control','no-store').json({...state,serverNow:Date.now(),policy:AD_POLICY,rewardExpiryPolicy:process.env.AD_REWARD_EXPIRY||null,plan,verified:true,enabled:adConfigured(platform)&&!subscription.legacy,childDirected:process.env.AD_AUDIENCE_POLICY!=='general',appOpenEnabled:process.env.AD_APP_OPEN_ENABLED==='true'&&process.env.AD_AUDIENCE_POLICY==='general'&&(plan==='free'||plan==='basic'),rewardedUnit:adConfigured(platform)?rewardUnit(platform):null,appOpenUnit:(platform==='ios'?process.env.ADMOB_APP_OPEN_AD_UNIT_ID_IOS:process.env.ADMOB_APP_OPEN_AD_UNIT_ID)||null});
  }catch{return res.status(503).json({error:'광고 보상 상태를 확인하지 못했어요.'});}
}
export async function adSession(req:Request,res:Response){
  if(!adConfigured(req.body?.platform))return res.status(503).json({error:'광고 보상 연결 준비 중이에요.',code:'ADS_NOT_CONFIGURED'});
  try{
    const uid=(req as any).uid;if(!uid)return res.sendStatus(401);
    const subscription=await creditOperation(uid,'status');
    if(subscription.legacy)return res.status(409).json({error:'기존 구독의 크레딧 전환을 먼저 확인해 주세요.'});
    const customData=await issueAdCreditSession(getAdminFirestore(),uid,rewardUnit(req.body?.platform)!);
    return res.setHeader('Cache-Control','no-store').json({customData,rewardCredits:AD_POLICY.rewardCredits});
  }catch(e:any){return res.status(e.code==='AD_DAILY_LIMIT'?429:e.code==='AD_ALREADY_PENDING'?409:503).json({code:e.code||'AD_UNAVAILABLE',error:e.code==='AD_DAILY_LIMIT'?'오늘 광고 보상을 모두 받았어요.':e.code==='AD_ALREADY_PENDING'?'이미 준비한 광고가 있어요. 잠시 후 다시 시도해 주세요.':'광고를 준비하지 못했어요.'});}
}
export async function adSessionStatus(req:Request,res:Response){
  const uid=(req as any).uid,nonce=req.params.nonce;
  if(!uid)return res.sendStatus(401);
  if(typeof nonce!=='string'||!/^[A-Za-z0-9_-]{32}$/.test(nonce))return res.sendStatus(400);
  try{const session=(await getAdminFirestore().collection('adRewardSessions').doc(nonce).get()).data();
    if(!session||session.uid!==uid)return res.sendStatus(404);
    return res.setHeader('Cache-Control','no-store').json({confirmed:session.consumed===true&&session.granted===true,finished:session.consumed===true});
  }catch{return res.sendStatus(503);}
}
export async function closeAdSession(req:Request,res:Response){
  const uid=(req as any).uid,nonce=req.params.nonce;if(!uid)return res.sendStatus(401);
  if(typeof nonce!=='string'||!/^[A-Za-z0-9_-]{32}$/.test(nonce))return res.sendStatus(400);
  try{const db=getAdminFirestore();await db.runTransaction(async(tx:any)=>{
    const session=(await tx.get(db.collection('adRewardSessions').doc(nonce))).data();
    if(!session||session.uid!==uid)throw Error('SESSION_NOT_FOUND');
    const pending=db.collection('users').doc(uid).collection('adRewardState').doc('pending');
    if((await tx.get(pending)).data()?.nonce===nonce)tx.delete(pending);
    // Do not consume the session: a delayed signed callback may still grant it.
  });return res.sendStatus(204);}catch{return res.sendStatus(404);}
}
