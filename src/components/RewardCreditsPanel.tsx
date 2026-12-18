import {useEffect,useRef,useState} from 'react';
import {Capacitor} from '@capacitor/core';
import {auth} from '../lib/firebase';
import {getAdStatus,watchCreditAd,showAdPrivacyOptions,AD_POLICY,type AdStatus} from '../services/adService';
export default function RewardCreditsPanel({uid,continueAnswer=false,onConfirmed}:{uid?:string;continueAnswer?:boolean;onConfirmed?:()=>void}){
  const [status,setStatus]=useState<AdStatus|null>(null),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
  const generation=useRef(0),confirmed=useRef(onConfirmed);confirmed.current=onConfirmed;
  const native=Capacitor.isNativePlatform()&&(import.meta as any).env.VITE_ADS_ENABLED==='true';
  useEffect(()=>{let active=true;generation.current++;setStatus(null);setMessage('');setBusy(false);
    if(uid&&native)void getAdStatus().then(s=>{if(active&&auth.currentUser?.uid===uid)setStatus(s);}).catch(()=>{if(active)setMessage('광고 보상 연결 준비 중이에요.');});
    return()=>{active=false;generation.current++;};
  },[uid,native]);
  useEffect(()=>{
    if(!uid||!native||!status||!Number.isFinite(status.serverNow))return;
    let active=true;
    const refresh=()=>{if(!document.hidden)void getAdStatus().then(s=>{if(active&&auth.currentUser?.uid===uid)setStatus(s);}).catch(()=>{});};
    const timer=setTimeout(refresh,Math.max(1000,status.resetAt-status.serverNow+1000));
    document.addEventListener('visibilitychange',refresh);
    return()=>{active=false;clearTimeout(timer);document.removeEventListener('visibilitychange',refresh);};
  },[uid,native,status?.resetAt,status?.serverNow]);
  async function watch(){if(busy)return;const version=generation.current;setBusy(true);setMessage('광고를 준비하고 있어요…');
    try{await watchCreditAd();if(version!==generation.current||auth.currentUser?.uid!==uid)return;setStatus(await getAdStatus());setMessage(`${AD_POLICY.rewardCredits}크레딧 지급을 확인했어요.`);confirmed.current?.();}
    catch(e){if(version===generation.current)setMessage(e instanceof Error?e.message:'광고를 확인하지 못했어요.');}
    finally{if(version===generation.current)setBusy(false);}
  }
  return <div className="rounded-2xl border border-slate-200 p-4 space-y-3 text-sm" aria-label="광고 보상 크레딧">
    <strong>광고 보상 크레딧</strong>
    <dl className="grid grid-cols-2 gap-2 text-xs"><dt>현재 보유</dt><dd className="text-right">{status?status.balance.toLocaleString():'확인 필요'}</dd><dt>기본 지급 잔액</dt><dd className="text-right">{status?status.baseBalance.toLocaleString():'확인 필요'}</dd><dt>광고 보상 잔액</dt><dd className="text-right">{status?status.rewardBalance.toLocaleString():'확인 필요'}</dd><dt>오늘 남은 보상</dt><dd className="text-right">{status?`${status.rewardsRemaining}회 / ${AD_POLICY.dailyRewardLimit}회`:'확인 필요'}</dd></dl>
    <p className="text-xs text-slate-500">선택한 광고를 끝까지 보면 {AD_POLICY.rewardCredits}크레딧 · 하루 최대 {(AD_POLICY.rewardCredits*AD_POLICY.dailyRewardLimit).toLocaleString()}크레딧</p>
    {status&&<p className="text-xs text-slate-500">다음 횟수 초기화: {new Date(status.resetAt).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'})} (한국 시간)</p>}
    <button disabled={busy||!native||!status?.enabled||status.rewardsRemaining<1} onClick={()=>void watch()} className="w-full min-h-11 rounded-xl bg-blue-600 text-white text-sm font-bold disabled:opacity-40">{busy?'광고 보상 확인 중…':continueAnswer?'광고 보고 답변 이어받기':`광고 보고 ${AD_POLICY.rewardCredits}크레딧 받기`}</button>
    {status?.rewardExpiryPolicy==='never'&&<p className="text-xs text-slate-500">광고 보상 크레딧은 만료 없이 사용할 수 있어요.</p>}
    <p className="text-xs text-slate-500">{native?'광고는 선택 사항이에요. 시청하지 않아도 기본 학습 기능을 이용할 수 있어요.':Capacitor.isNativePlatform()?'이 앱 버전은 아직 광고 연결 전이에요. 광고가 연결된 새 버전에서 이용해 주세요.':'웹에서는 광고를 재생하거나 보상을 지급하지 않아요.'}</p>
    {continueAnswer&&<p className="text-xs text-slate-500">질문은 유지돼요. 보상 확인 후 다시 요청하며, 긴 질문·사진은 200크레딧보다 많이 필요할 수 있어요.</p>}
    {message&&<p role="status" className="text-xs text-slate-500">{message}</p>}
    {native&&status?.enabled&&<button onClick={()=>void showAdPrivacyOptions().catch(()=>setMessage('현재 광고 개인정보 옵션을 열 수 없어요.'))} className="text-xs underline text-slate-500">광고 개인정보 옵션</button>}
  </div>;
}
