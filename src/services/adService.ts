import {Capacitor,type PluginListenerHandle} from '@capacitor/core';
import {auth} from '../lib/firebase';
import {robustFetch} from '../lib/api';
import {AD_POLICY,appOpenAllowed,type AdPlan} from '../../shared/adPolicy';
export type AdStatus={balance:number;baseBalance:number;rewardBalance:number;rewardCredits:number;rewardsRemaining:number;resetAt:number;serverNow:number;rewardExpiryPolicy?:'never'|'kst-day'|'30-days'|null;enabled:boolean;childDirected:boolean;plan:AdPlan;verified:boolean;appOpenEnabled:boolean;rewardedUnit:string|null;appOpenUnit:string|null};
let showing=false,initialized=false;
const nativeEnabled=()=>Capacitor.isNativePlatform()&&(import.meta as any).env.VITE_ADS_ENABLED==='true';
export async function getAdStatus():Promise<AdStatus>{const r=await robustFetch(`/api/ad/status?platform=${Capacitor.getPlatform()}`);if(!r.ok)throw Error('광고 보상 상태를 확인하지 못했어요.');return r.json();}
async function prepare(status:AdStatus,allowConsentForm=true){
  if(!nativeEnabled())throw Error('광고는 설정이 완료된 앱에서 이용할 수 있어요.');
  const {AdMob,AdmobConsentStatus,MaxAdContentRating}=await import('@capacitor-community/admob');
  let consent=await AdMob.requestConsentInfo({tagForUnderAgeOfConsent:true});
  if(consent.isConsentFormAvailable&&consent.status===AdmobConsentStatus.REQUIRED){if(!allowConsentForm)throw Error('광고 동의 확인 필요');consent=await AdMob.showConsentForm();}
  if(!consent.canRequestAds)throw Error('광고 동의 상태로 인해 광고를 표시할 수 없어요. 기본 학습은 계속 이용할 수 있어요.');
  if(!initialized){await AdMob.initialize({tagForChildDirectedTreatment:status.childDirected,tagForUnderAgeOfConsent:true,maxAdContentRating:MaxAdContentRating.General});initialized=true;}
  return AdMob;
}
export async function showAdPrivacyOptions(){if(!nativeEnabled())throw Error('광고 설정이 아직 활성화되지 않았어요.');const {AdMob}=await import('@capacitor-community/admob');await AdMob.showPrivacyOptionsForm();}
/** Only the signed SSV callback grants credits. SDK events never change a balance. */
export async function watchCreditAd(){
  if(showing)throw Error('이미 광고를 확인하고 있어요.');showing=true;
  const owner=auth.currentUser?.uid;
  const handles:PluginListenerHandle[]=[];
  let issuedNonce='';
  try{
    const status=await getAdStatus();if(!status.enabled||!status.rewardedUnit)throw Error('광고 보상 연결 준비 중이에요.');
    if(!status.rewardsRemaining)throw Error('오늘 광고 보상을 모두 받았어요.');
    const AdMob=await prepare(status);
    if(!owner||auth.currentUser?.uid!==owner)throw Error('로그인 상태가 바뀌었어요.');
    const response=await robustFetch('/api/ad/reward-session',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({platform:Capacitor.getPlatform()})}),session=await response.json();
    if(!response.ok)throw Error(session.error||'광고를 준비하지 못했어요.');
    issuedNonce=session.customData;
    await AdMob.prepareRewardVideoAd({adId:status.rewardedUnit,npa:true,ssv:{customData:session.customData}});
    if(auth.currentUser?.uid!==owner)throw Error('로그인 상태가 바뀌었어요.');
    const {RewardAdPluginEvents}=await import('@capacitor-community/admob');
    await new Promise<void>(async(resolve,reject)=>{
      const timeout=setTimeout(()=>reject(Error('광고 응답이 지연되고 있어요. 앱을 다시 확인해 주세요.')),5*60_000);
      const finish=(error?:Error)=>{clearTimeout(timeout);error?reject(error):resolve();};
      try{
        handles.push(await AdMob.addListener(RewardAdPluginEvents.Dismissed,()=>finish()));
        handles.push(await AdMob.addListener(RewardAdPluginEvents.FailedToShow,()=>finish(Error('광고를 표시하지 못했어요.'))));
        void AdMob.showRewardVideoAd().catch(()=>finish(Error('광고를 완료하지 못했어요.')));
      }catch{finish(Error('광고를 시작하지 못했어요.'));}
    });
    for(let attempt=0;attempt<15;attempt++){
      if(auth.currentUser?.uid!==owner)throw Error('계정이 바뀌었어요. 원래 계정에서 보상을 확인해 주세요.');
      const r=await robustFetch(`/api/ad/reward-session/${encodeURIComponent(session.customData)}`),result=r.ok?await r.json():{};
      if(result.confirmed){window.dispatchEvent(new Event('ttok:usage-updated'));return;}
      if(result.finished)throw Error('오늘 지급 한도를 확인해 주세요.');
      await new Promise(resolve=>setTimeout(resolve,2000));
    }
    throw Error('보상 확인 중이에요. 완료하지 않은 광고에는 보상이 없으며, 완료했다면 잠시 후 내역에서 확인해 주세요.');
  }finally{await Promise.allSettled(handles.map(h=>h.remove()));if(issuedNonce&&auth.currentUser?.uid===owner)void robustFetch(`/api/ad/reward-session/${encodeURIComponent(issuedNonce)}/close`,{method:'POST'}).catch(()=>{});showing=false;}
}
export async function tryAppOpenAd(input:{loading:()=>boolean;timerRunning:()=>boolean;isCurrent:()=>boolean}){
  if(!nativeEnabled()||showing)return;
  let first=true,last=0;
  try{first=localStorage.getItem('ttok:ads:launched')!=='1';localStorage.setItem('ttok:ads:launched','1');last=Number(localStorage.getItem('ttok:ads:last-open')||0);}catch{return;}
  if(first||!input.loading()||input.timerRunning())return;
  const owner=auth.currentUser?.uid;
  try{
    const status=await getAdStatus();
    const allowed=()=>input.isCurrent()&&auth.currentUser?.uid===owner&&appOpenAllowed({plan:status.plan,verified:status.verified,eligible:status.appOpenEnabled,firstLaunch:first,loading:input.loading(),timerRunning:input.timerRunning(),lastShownAt:last,now:Date.now()})&&!document.hidden;
    if(!status.appOpenUnit||!allowed())return;
    const AdMob=await prepare(status,false);if(!allowed())return;
    await AdMob.loadAppOpen({adId:status.appOpenUnit});
    const latest=await getAdStatus();
    if(!latest.appOpenEnabled||!['free','basic'].includes(latest.plan))return;
    // A late load must never interrupt study after the loading screen disappeared.
    if(!allowed()||showing)return;showing=true;
    try{localStorage.setItem('ttok:ads:last-open',String(Date.now()));await AdMob.showAppOpen({adId:status.appOpenUnit});}finally{showing=false;}
  }catch{/* An ad failure must not block entry. */}
}
export {AD_POLICY};
