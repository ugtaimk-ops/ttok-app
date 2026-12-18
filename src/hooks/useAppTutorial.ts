import {useEffect,useRef,useState} from 'react';
import {needsTutorial,tutorialKey} from '../lib/tutorial';
export function useAppTutorial(uid:string|undefined,ready:boolean){
  const checked=useRef<string|null>(null);
  const [owner,setOwner]=useState<string|null>(null);
  useEffect(()=>{
    if(!uid){checked.current=null;setOwner(null);return;}
    if(!ready||checked.current===uid)return;
    checked.current=uid;
    let needed=true;
    try{needed=needsTutorial(localStorage,uid);}catch{/* Storage may be disabled. */}
    if(needed)setOwner(uid);
  },[uid,ready]);
  return {open:!!uid&&owner===uid&&ready,start:()=>{if(uid&&ready)setOwner(uid);},
    finish:()=>{if(uid){try{localStorage.setItem(tutorialKey(uid),'done');}catch{/* Session-only completion. */}}setOwner(null);}};
}
