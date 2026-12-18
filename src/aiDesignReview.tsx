import {useState} from 'react';
import {createRoot} from 'react-dom/client';
import AiChatScreen from './components/AiChatScreen';
import PremiumSection from './components/PremiumSection';
import ChatPersonalizationDialog from './components/chat/ChatPersonalizationDialog';
import {DEFAULT_PERSONALIZATION} from '../shared/chatPersonalization';
import './index.css';
function Review(){
  const [personal,setPersonal]=useState(false),[preferences,setPreferences]=useState({...DEFAULT_PERSONALIZATION});
  return <div style={{minHeight:'100vh',background:'#edf2fa',color:'#17263e',padding:24,overflow:'auto'}}>
    <header style={{maxWidth:850,margin:'0 auto 20px'}}><h1 className="font-black text-xl">똑 AI 개편 · 로컬 검토</h1><p className="text-xs text-slate-500 mt-2">실제 화면 컴포넌트입니다. 잔액은 검토용 예시이며 운영 정책과 결제는 변경하지 않았어요.</p><button className="mt-3 rounded-xl bg-white p-3 text-sm text-blue-600 font-bold" onClick={()=>setPersonal(true)}>개인화 설정 화면 검토</button></header>
    <main style={{display:'flex',justifyContent:'center',alignItems:'flex-start',gap:24,flexWrap:'wrap'}}>
      <div className="ai-review-phone" style={{width:390,height:820,border:'7px solid #17263e',borderRadius:40,overflow:'hidden',background:'#fff'}}><AiChatScreen darkMode={false} isActive/></div>
      <div style={{width:390,height:820,border:'7px solid #17263e',borderRadius:40,overflow:'auto',background:'#f8fafc',padding:16}}><h2 className="my-4 text-lg font-black">요금제 화면</h2><PremiumSection darkMode={false} user={{name:'검토용',school:'',grade:'',classNum:'',goal:'',avatarUrl:'',aiCredits:{balance:1000,plans:[],expiresAt:null,policyVersion:8,nextGrantAt:Date.UTC(2026,10,28,15)}}}/></div>
    </main>
    {personal&&<ChatPersonalizationDialog darkMode={false} value={preferences} onChange={patch=>setPreferences(v=>({...v,...patch}))} onReset={()=>setPreferences({...DEFAULT_PERSONALIZATION})} onClose={()=>setPersonal(false)}/>}
  </div>;
}
createRoot(document.getElementById('root')!).render(<Review/>);
