import { createHash } from 'node:crypto';
import { AsyncLocalStorage } from 'node:async_hooks';
import { getAdminFirestore } from './usageService';
import { runCreditTransaction, recoverCreditReservations, type CreditUsage, type CreditSubscription } from "./creditLedger";
import { LEGACY_PLUS_PRODUCTS } from "../shared/creditPlans";

export const creditsEnabled = () => process.env.MONETIZATION_V7_ENABLED === 'true';
export const creditContext = new AsyncLocalStorage<{uid: string; requestId: string;verifiedSubscription?:Promise<CreditSubscription>}>();
type Period = {plan: 'basic'|'pro'|'max'; id: string; startsAt: number; expiresAt: number; renews?: boolean};
// Only explicitly configured NEW products enter credit billing. Existing
// subscriptions keep their existing quota path until a reviewed migration.
export function verifiedCreditPeriods(subscriber: any, mapping: Record<string,string>, now: number) {
  const periods: Period[] = [];
  let legacy = false;
  let migrationRequired = false;
  for (const [key, raw] of Object.entries(subscriber?.subscriptions || {})) {
    const sub = raw as any;
    const start = Date.parse(sub?.purchase_date), end = Date.parse(sub?.expires_date);
    if (!['play_store','app_store'].includes(sub?.store) || sub.refunded_at || !Number.isFinite(start) || !Number.isFinite(end) || start > now || end <= now) continue;
    const product=key.split(':')[0];
    if(LEGACY_PLUS_PRODUCTS.includes(product as any)) {legacy=true;migrationRequired=true;continue;}
    const plan = mapping[product];
    if (!['basic','pro','max'].includes(plan)) { legacy = true; continue; }
    periods.push({plan: plan as Period['plan'], id:createHash('sha256').update(`${key}:${start}`).digest('hex'), startsAt:start, expiresAt:end, renews:!sub.unsubscribe_detected_at && !sub.billing_issues_detected_at});
  }
  // Never silently turn a legacy/lifetime entitlement into a free account.
  if (!periods.length && Object.values(subscriber?.entitlements || {}).some((e:any)=>!e.expires_date || Date.parse(e.expires_date)>now)) legacy=true;
  if(Object.values(subscriber?.entitlements||{}).some((e:any)=>
    (!e.expires_date||Date.parse(e.expires_date)>now)&&LEGACY_PLUS_PRODUCTS.includes(String(e.product_identifier||'').split(':')[0] as any))) {
    legacy=true;migrationRequired=true;
  }
  return {periods, legacy, migrationRequired};
}

async function verified(uid: string) {
  const verificationStartedAt=Date.now();
  const secret=process.env.REVENUECAT_SECRET_API_KEY;
  if (!secret) throw Error('Subscription verification unavailable');
  const response=await fetch(`https://api.revenuecat.com/v1/subscribers/${encodeURIComponent(uid)}`, {headers:{Authorization:`Bearer ${secret}`},signal:AbortSignal.timeout(10000)});
  if(!response.ok) throw Error('Subscription verification failed');
  const data=await response.json();
  const map=JSON.parse(process.env.CREDIT_PRODUCT_MAP_JSON || '{}');
  if(!map || typeof map!=='object' || Array.isArray(map)) throw Error('Invalid credit product mapping');
  return {...verifiedCreditPeriods(data.subscriber,map,Date.now()),verificationStartedAt};
}

/** All wallet writes serialize in Firestore; request markers are separate,
 * permanent documents rather than an ever-growing map inside the wallet. */
export async function creditOperation(uid:string, operation:'status'|'reserve'|'settle'|'release'|'prepare', requestId='', amount=0, usage?:CreditUsage) {
  if(operation!=='status' && !/^[A-Za-z0-9_-]{16,128}$/.test(requestId)) throw Error('Invalid request ID');
  const context=creditContext.getStore();
  let subscription:CreditSubscription|null=null;
  if(operation==='status'||operation==='reserve'){
    if(context?.uid===uid)subscription=await (context.verifiedSubscription ||= verified(uid));
    else subscription=await verified(uid);
  }
  const db=getAdminFirestore();
  if(operation==='status'||operation==='reserve')await recoverCreditReservations(db,uid);
  return runCreditTransaction(db,uid,operation,subscription,requestId,amount,usage);
}
