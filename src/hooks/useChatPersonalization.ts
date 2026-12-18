import {useEffect,useState} from 'react';
import {DEFAULT_PERSONALIZATION,validPersonalization,type ChatPersonalization} from '../../shared/chatPersonalization';
import {readChatPreferences,writeChatPreferences} from '../lib/chatPreferenceStorage';
export function useChatPersonalization(uid:string|null) {
  const [state,setState]=useState<{owner:string|null;value:ChatPersonalization}>({owner:null,value:{...DEFAULT_PERSONALIZATION}});
  useEffect(()=>{
    let value={...DEFAULT_PERSONALIZATION};
    try {value=readChatPreferences(localStorage,uid);}catch{/* Private browsing still supports in-memory preferences. */}
    setState({owner:uid,value});
  },[uid]);
  const preferences=state.owner===uid?state.value:{...DEFAULT_PERSONALIZATION};
  function update(patch:Partial<ChatPersonalization>) {
    if(!uid||state.owner!==uid)return;
    const next={...preferences,...patch};if(!validPersonalization(next))return;
    setState({owner:uid,value:next});
    try{writeChatPreferences(localStorage,uid,next);}catch{/* Memory only if storage is unavailable. */}
  }
  return {preferences,update,reset:()=>update({...DEFAULT_PERSONALIZATION})};
}
