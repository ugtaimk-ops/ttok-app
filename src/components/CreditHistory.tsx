import {useEffect,useState} from 'react';
import {auth} from '../lib/firebase';
import {robustFetch} from '../lib/api';
type Item={id:string;kind:string;at:number;status:string;credits:number;plan?:string;source?:string;usage?:{model:string;inputTokens:number;outputTokens:number;thinkingTokens:number;estimatedUsd:number}};
export default function CreditHistory({uid}:{uid?:string}) {
  const [items,setItems]=useState<Item[]>([]),[error,setError]=useState(''),[busy,setBusy]=useState(false),[open,setOpen]=useState(false);
  useEffect(()=>{setItems([]);setError('');setOpen(false);},[uid]);
  async function load(){
    if(busy)return;setBusy(true);setError('');const owner=auth.currentUser?.uid;
    try {
      const response=await robustFetch('/api/credits/history'),data=await response.json();
      if(!response.ok)throw Error();
      if(auth.currentUser?.uid!==owner)return;
      setItems(Array.isArray(data.items)?data.items.filter((i:any)=>typeof i.id==='string'&&Number.isFinite(i.at)&&Number.isFinite(i.credits)):[]);
    }catch{if(auth.currentUser?.uid===owner)setError('내역을 불러오지 못했어요. 운영 서버에 새 내역 기능이 아직 반영되지 않았을 수 있어요.');}
    finally{setBusy(false);}
  }
  return <div className="border-t border-slate-200 pt-3"><button aria-expanded={open} className="text-sm font-bold text-blue-600" onClick={()=>{setOpen(!open);if(!open)void load();}}>크레딧 지급·사용 내역 {open?'접기':'보기'}</button>
    {open&&<div className="mt-3 space-y-3 max-h-72 overflow-y-auto text-xs" aria-live="polite">{busy&&<p>내역을 불러오는 중…</p>}{error&&<p role="alert">{error}<button onClick={load} className="ml-2 underline">다시 시도</button></p>}
    {!busy&&!error&&!items.length&&<p className="text-slate-500">저장된 크레딧 내역이 없어요.</p>}
    {items.map(i=><div key={`${i.kind}:${i.id}`} className="rounded-xl bg-slate-400/5 p-3"><div className="flex justify-between gap-2"><strong>{i.kind==='grant'?(i.source==='ad'?'광고 보상 지급':'기본 크레딧 지급'):i.status==='released'?'예약 반환':i.status==='reserved'?'사용 예약':'AI 사용'}</strong><span>{i.kind==='grant'?'+':i.status==='released'?'':'−'}{i.credits.toLocaleString()}</span></div><p className="mt-1 text-slate-500">{new Date(i.at).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'})} (한국 시간)</p>
    {i.usage&&<p className="mt-1 text-slate-500">{i.usage.model} · 입력 {i.usage.inputTokens} / 출력 {i.usage.outputTokens} / 추론 {i.usage.thinkingTokens}토큰 · ${Number(i.usage.estimatedUsd).toFixed(6)}</p>}</div>)}
    <p className="text-slate-500">최근 저장된 내역을 표시해요. 이전 버전에는 상세 내역이 없을 수 있어요. 예약 금액은 실제 사용액으로 정산됩니다.</p></div>}
  </div>;
}
