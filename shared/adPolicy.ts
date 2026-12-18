/** Shared display policy. Only the server can grant rewards. No banner format. */
export const AD_POLICY=Object.freeze({version:1,rewardCredits:200,dailyRewardLimit:10,appOpenIntervalMs:30*60_000,sessionTtlMs:10*60_000});
// Only for AdMob's signed console URL check. Never identifies a user or grants a reward.
export const ADMOB_SSV_SETUP_DATA='ddok_ssv_setup_validation_only_0';
export type AdPlan='free'|'basic'|'pro'|'max'|'legacy';
export function appOpenAllowed(input:{plan:AdPlan;verified:boolean;eligible:boolean;firstLaunch:boolean;loading:boolean;timerRunning:boolean;lastShownAt:number;now:number}){
  return input.verified&&input.eligible&&!input.firstLaunch&&input.loading&&!input.timerRunning&&
    (input.plan==='free'||input.plan==='basic')&&Number.isFinite(input.now)&&
    input.now-input.lastShownAt>=AD_POLICY.appOpenIntervalMs;
}
