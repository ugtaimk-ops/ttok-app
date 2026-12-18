import { createHash, randomBytes, verify } from "node:crypto";
import { getAdminFirestore } from "./usageService";
import { emptyState, grantAdReward, type QuotaState } from "./entitlements";
import {applyAdCreditReward} from './adCreditStore';
import {AD_POLICY,ADMOB_SSV_SETUP_DATA} from '../shared/adPolicy';

const KEYS_URL = "https://www.gstatic.com/admob/reward/verifier-keys.json";
let cachedKeys: Map<string, string> | null = null;
let keysExpireAt = 0;
let keysFetchedAt=0;
let keysInFlight: Promise<Map<string, string>> | null = null;

async function getKeys(force=false): Promise<Map<string, string>> {
  if(force&&Date.now()-keysFetchedAt>=60_000){cachedKeys=null;keysExpireAt=0;}
  if (cachedKeys && Date.now() < keysExpireAt) return cachedKeys;
  if (!keysInFlight) keysInFlight = (async () => {
    const response = await fetch(KEYS_URL, { signal: AbortSignal.timeout(8000) });
    if (!response.ok) throw new Error("AdMob verification keys unavailable");
    const data = await response.json() as { keys?: Array<{ keyId: number; pem: string }> };
    const keys = new Map((data.keys || []).filter((k) => Number.isInteger(k.keyId) && typeof k.pem === "string")
      .map((k) => [String(k.keyId), k.pem]));
    if (!keys.size) throw new Error("AdMob verification keys are empty");
    cachedKeys = keys;
    keysFetchedAt=Date.now();
    keysExpireAt = Date.now() + 12 * 60 * 60 * 1000;
    return keys;
  })().finally(() => { keysInFlight = null; });
  return keysInFlight;
}

export function verifyAdMobCallback(rawQuery: string, keys: Map<string, string>): URLSearchParams {
  if (rawQuery.length > 4096) throw new Error("Invalid callback length");
  const match = rawQuery.match(/^(.*)&signature=([A-Za-z0-9_-]+)&key_id=(\d+)$/);
  if (!match) throw new Error("Invalid callback format");
  const [, signedPart, encodedSignature, keyId] = match;
  const publicKey = keys.get(keyId);
  if (!publicKey) throw new Error("Unknown AdMob verification key");
  if (!verify("sha256", Buffer.from(signedPart, "utf8"), publicKey, Buffer.from(encodedSignature, "base64url"))) {
    throw new Error("Invalid AdMob signature");
  }
  return new URLSearchParams(signedPart);
}

// SSV may send the numeric network unit ID while the SDK needs the full ID.
export function validatedAdMobReward(rawQuery:string,keys:Map<string,string>,units:string[],now=Date.now()){
  const params=verifyAdMobCallback(rawQuery,keys);
  for(const key of ['transaction_id','custom_data','timestamp','ad_unit','reward_item','reward_amount'])
    if(params.getAll(key).length!==1)throw Error('Duplicate or missing AdMob claim');
  const rawUnit=params.get('ad_unit')||'';
  const unit=units.find(id=>rawUnit===id||(/^ca-app-pub-\d+\/\d+$/.test(id)&&rawUnit===id.split('/')[1]));
  const txId=params.get('transaction_id')||'',nonce=params.get('custom_data')||'',timestamp=Number(params.get('timestamp'));
  if(!unit||!/^[A-Za-z0-9_-]{16,256}$/.test(txId)||!/^[A-Za-z0-9_-]{32}$/.test(nonce)
    ||params.get('reward_item')!=='ai_credit'||!['1',String(AD_POLICY.rewardCredits)].includes(params.get('reward_amount')||'')||!Number.isSafeInteger(timestamp)
    ||timestamp>now+300_000||now-timestamp>7*86400_000)throw Error('Invalid AdMob reward claims');
  return {params,txId,nonce,timestamp,unit};
}

export async function createAdRewardSession(uid: string): Promise<string> {
  const nonce = randomBytes(24).toString("base64url");
  const now = Date.now();
  await getAdminFirestore().collection("adRewardSessions").doc(nonce).create({ uid, createdAt: now,
    expiresAt: now + 10 * 60_000, consumed: false });
  return nonce;
}

export function isAdMobSetupVerification(verified:{nonce:string;params:URLSearchParams}){
  return verified.nonce===ADMOB_SSV_SETUP_DATA&&verified.params.get('reward_amount')===String(AD_POLICY.rewardCredits);
}

export function verifyAdMobSetupCallback(rawQuery:string,keys:Map<string,string>,now=Date.now()){
  const params=verifyAdMobCallback(rawQuery,keys);
  if(params.getAll('custom_data').length!==1||params.get('custom_data')!==ADMOB_SSV_SETUP_DATA)return false;
  // The console sends sample reward claims, not an issued user ad session.
  // This branch verifies connectivity/signature only and can never pay credits.
  const timestamp=Number(params.get('timestamp'));
  if(params.getAll('timestamp').length!==1||!Number.isSafeInteger(timestamp)||timestamp>now+300_000||now-timestamp>7*86400_000)
    throw Error('Invalid AdMob setup timestamp');
  return true;
}

export async function acceptAdMobCallback(rawQuery: string): Promise<"granted" | "duplicate" | "daily-cap" | "setup-verified"> {
  const expectedUnits=[process.env.ADMOB_REWARDED_AD_UNIT_ID,process.env.ADMOB_REWARDED_AD_UNIT_ID_IOS].filter(Boolean);
  if (!expectedUnits.length) throw new Error("AdMob reward unit is not configured");
  let keys=await getKeys();
  const keyId=rawQuery.match(/&key_id=(\d+)$/)?.[1];
  if(keyId&&!keys.has(keyId)){keys=await getKeys(true);if(!keys.has(keyId))throw Error('AdMob verification key unavailable');}
  const now=Date.now();
  if(verifyAdMobSetupCallback(rawQuery,keys,now))return 'setup-verified';
  const verified=validatedAdMobReward(rawQuery,keys,expectedUnits as string[],now);
  if(isAdMobSetupVerification(verified))return 'setup-verified';
  const {params,txId,nonce,timestamp,unit:expectedUnit}=verified;
  if(params.get('reward_amount')===String(AD_POLICY.rewardCredits)){
    if(process.env.MONETIZATION_V7_ENABLED!=='true'||process.env.AD_CREDITS_ENABLED!=='true')throw Error('AdMob credits not configured');
    if(!/^[A-Za-z0-9_-]{16,256}$/.test(txId)||!/^[A-Za-z0-9_-]{32}$/.test(nonce)||params.get('reward_item')!=='ai_credit'||!Number.isSafeInteger(timestamp)||timestamp>now+300_000||now-timestamp>7*86400_000)throw Error('Invalid AdMob reward claims');
    return applyAdCreditReward(getAdminFirestore(),{txId,nonce,unit:expectedUnit,timestamp},process.env.AD_REWARD_EXPIRY,now);
  }
  // Only callbacks for previously issued v6 sessions retain the old accounting.
  if(process.env.MONETIZATION_V6_ENABLED!=='true')throw Error('Legacy AdMob rewards disabled');
  if (!/^[a-fA-F0-9]{16,128}$/.test(txId) || !/^[A-Za-z0-9_-]{32}$/.test(nonce) ||
      params.get("reward_item") !== "ai_credit" ||
      params.get("reward_amount") !== "1" || !Number.isFinite(timestamp) || Math.abs(now - timestamp) > 15 * 60_000) {
    throw new Error("Invalid AdMob reward claims");
  }
  const db = getAdminFirestore();
  const transactionRef = db.collection("adRewardTransactions").doc(createHash("sha256").update(txId).digest("hex"));
  const sessionRef = db.collection("adRewardSessions").doc(nonce);
  return db.runTransaction(async (tx: any) => {
    if ((await tx.get(transactionRef)).exists) return "duplicate";
    const session = await tx.get(sessionRef);
    const info = session.data();
    if (!session.exists || info?.policy==='credits-v1' || info?.consumed || info?.expiresAt <= now || typeof info?.uid !== "string") {
      throw new Error("AdMob session expired");
    }
    const uid = info.uid;
    if ((await tx.get(db.collection("deletedAccounts").doc(uid))).exists) throw new Error("Account deleted");
    const quotaRef = db.collection("users").doc(uid).collection("monetization").doc("v6");
    const quotaSnap = await tx.get(quotaRef);
    const state = quotaSnap.exists ? quotaSnap.data() as QuotaState : emptyState();
    const result = grantAdReward(state, txId, now);
    tx.create(transactionRef, { uid, createdAt: now, granted: result.granted });
    tx.update(sessionRef, { consumed: true, transactionId: txId });
    if (!result.granted) return "daily-cap";
    tx.set(quotaRef, { ...result.state, schemaVersion: 6, updatedAt: now,
      lastVerifiedAt: quotaSnap.data()?.lastVerifiedAt || now });
    return "granted";
  });
}
