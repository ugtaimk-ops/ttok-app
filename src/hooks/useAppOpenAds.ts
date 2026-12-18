import {useEffect,useRef} from 'react';
import {tryAppOpenAd} from '../services/adService';
/** Do not delay startup. Unknown cross-app timer state suppresses app-open ads. */
export function useAppOpenAds(loading:boolean,uid?:string){
  const current=useRef({loading,uid,timerRunning:true});current.current.loading=loading;current.current.uid=uid;
  useEffect(()=>{
    const timer=(e:Event)=>{const state=(e as CustomEvent).detail;current.current.timerRunning=state?.running!==false;};
    window.addEventListener('ttok:timer-state',timer);return()=>window.removeEventListener('ttok:timer-state',timer);
  },[]);
  useEffect(()=>{
    if(!uid||!loading)return;let active=true;
    void tryAppOpenAd({loading:()=>current.current.loading,timerRunning:()=>current.current.timerRunning,isCurrent:()=>active&&current.current.uid===uid});
    return()=>{active=false;};
  },[uid,loading]);
}
