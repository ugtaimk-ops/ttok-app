import type { Request, Response } from 'express';
import { getAdminFirestore } from './usageService';
import { creditsEnabled } from './creditStore';
import { purchasableCreditProducts, CREDIT_POLICY_VERSION, PLAN_CREDITS } from '../shared/creditPlans';
export function creditRequestHistoryItem(id:string,data:any) {
  const hold=data.hold || {};
  return {id,kind:'usage',at:data.updatedAt,status:hold.status,
    credits:hold.status==='released'?0:hold.status==='settled'?Math.max(0,(hold.actual||0)-(hold.uncovered||0)):hold.reserved,
    usage:data.usage || null};
}
export function creditProductCatalog(_req:Request,res:Response) {
  if(!creditsEnabled()) return res.status(404).json({code:'CREDITS_DISABLED'});
  try {
    const mapping=JSON.parse(process.env.CREDIT_PRODUCT_MAP_JSON || '{}');
    if(!mapping || typeof mapping!=='object' || Array.isArray(mapping)) throw Error();
    return res.setHeader('Cache-Control','no-store').json({products:purchasableCreditProducts(mapping),policyVersion:CREDIT_POLICY_VERSION,allowances:PLAN_CREDITS});
  } catch { return res.status(503).json({code:'PRODUCTS_UNAVAILABLE'}); }
}
export async function creditHistory(req:Request,res:Response) {
  if(!creditsEnabled()) return res.status(404).json({code:'CREDITS_DISABLED'});
  const uid=(req as any).uid;
  if(!uid) return res.status(401).json({code:'AUTH_REQUIRED'});
  try {
    const user=getAdminFirestore().collection('users').doc(uid);
    const [requests,grants]=await Promise.all([
      user.collection('aiRequests').orderBy('updatedAt','desc').limit(30).get(),
      user.collection('aiGrants').orderBy('createdAt','desc').limit(20).get(),
    ]);
    const items=[...requests.docs.map(d=>creditRequestHistoryItem(d.id,d.data())),...grants.docs.map(d=>{const data=d.data();return {id:d.id,kind:'grant',at:data.createdAt,status:'granted',credits:data.granted,plan:data.plan,source:data.source||'base'};})]
      .sort((a,b)=>b.at-a.at).slice(0,40);
    return res.setHeader('Cache-Control','no-store').json({items,policyVersion:CREDIT_POLICY_VERSION});
  } catch { return res.status(503).json({error:'크레딧 내역을 불러오지 못했어요.',code:'HISTORY_UNAVAILABLE'}); }
}
