import {useEffect,useRef,useState} from 'react';
import {ArrowDown,Check,Copy,Menu,SquarePen,MoreHorizontal,SlidersHorizontal,Trash2,X} from 'lucide-react';
import ChatPromptCards from './chat/ChatPromptCards';
import ChatPersonalizationDialog from './chat/ChatPersonalizationDialog';
import ChatComposer from './chat/ChatComposer';
import RewardCreditsPanel from './RewardCreditsPanel';
import {useScreenBack} from '../lib/screenBack';
import type {ScheduleItem,TodoItem} from '../types';
import {useStudyChat} from '../hooks/useStudyChat';
import './chat/chat.css';
import aiLogo from '../assets/ddok-ai-logo.png';
import ChatHistory from './chat/ChatHistory';

type Props={darkMode:boolean;isActive:boolean;initialHelperMode?:string;schedules?:ScheduleItem[];todos?:TodoItem[]};
export default function AiChatScreen({darkMode,isActive,schedules=[],todos=[]}:Props){
  const chat=useStudyChat({isActive,schedules,todos});
  const {messages,text,setText,busy,error,setError,shareSchedule,setShareSchedule,preferences,updatePreferences,resetPreferences,end,clearConversation}=chat;
  const [personal,setPersonal]=useState(false),[menuOpen,setMenuOpen]=useState(false),[suggest,setSuggest]=useState(false);
  const [historyOpen,setHistoryOpen]=useState(false);
  const historyButton=useRef<HTMLButtonElement>(null);
  useScreenBack(()=>{setHistoryOpen(false);return true;},isActive&&historyOpen,95);
  useEffect(()=>{setHistoryOpen(false);},[chat.uid,isActive]);
  const [copied,setCopied]=useState<number|null>(null);
  const [away,setAway]=useState(false);
  const input=useRef<HTMLTextAreaElement>(null);
  const menu=useRef<HTMLDivElement>(null),copyTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
  useScreenBack(()=>{setMenuOpen(false);return true;},isActive&&menuOpen,90);
  useEffect(()=>{if(!isActive){setMenuOpen(false);setPersonal(false);}},[isActive]);
  useEffect(()=>()=>{if(copyTimer.current)clearTimeout(copyTimer.current);},[]);
  useEffect(()=>{if(!menuOpen)return;const close=(e:PointerEvent)=>{if(!menu.current?.contains(e.target as Node))setMenuOpen(false);};document.addEventListener('pointerdown',close);return()=>document.removeEventListener('pointerdown',close);},[menuOpen]);
  useEffect(()=>{
    const thread=end.current?.parentElement;
    if(!thread||!isActive)return;
    const update=()=>setAway(thread.scrollHeight-thread.clientHeight-thread.scrollTop>90);
    const observer=new ResizeObserver(update);
    observer.observe(thread);
    thread.addEventListener('scroll',update,{passive:true});
    return ()=>{observer.disconnect();thread.removeEventListener('scroll',update);};
  },[end,isActive]);
  async function copy(value:string,index:number){try{await navigator.clipboard.writeText(value);setCopied(index);if(copyTimer.current)clearTimeout(copyTimer.current);copyTimer.current=setTimeout(()=>setCopied(null),1800);}catch{setError('복사할 수 없어요. 답변을 길게 눌러 복사해 주세요.');}}
  return <section className={`ddok-chat ${darkMode?'ddok-chat-dark':''}`} aria-label="똑 AI 대화">
    <header className="ddok-chat-header"><button className="ddok-chat-icon" ref={historyButton} aria-label="이전 대화 목록" aria-expanded={historyOpen} onClick={()=>setHistoryOpen(true)}><Menu size={22}/></button>
      <h1>똑 AI</h1>
      <div className="ddok-chat-header-actions"><button className="ddok-chat-icon" aria-label="새 채팅" onClick={()=>chat.openConversation(null)}><SquarePen size={21}/></button><div className="ddok-chat-menu-anchor" ref={menu} onKeyDown={e=>{if(e.key==='Escape'){setMenuOpen(false);menu.current?.querySelector('button')?.focus();}}}>
        <button className="ddok-chat-icon" aria-label="대화 메뉴" aria-expanded={menuOpen} aria-controls="ddok-chat-options" onClick={()=>setMenuOpen(v=>!v)}><MoreHorizontal size={23}/></button>
        {menuOpen&&<div id="ddok-chat-options" className="ddok-chat-popover" role="region" aria-label="대화 설정">

          <button disabled={busy} onClick={()=>{setMenuOpen(false);setPersonal(true);}}><SlidersHorizontal size={18}/>AI 개인화 설정</button><label className="ddok-chat-share"><input type="checkbox" checked={shareSchedule} disabled={busy} onChange={e=>setShareSchedule(e.target.checked)}/><span>내 일정 함께 보내기<small>일정·할 일 각 15개까지 AI에 전송해요.</small></span></label>
          <button disabled={busy||!messages.length} onClick={()=>{setMenuOpen(false);clearConversation();}}><Trash2 size={18}/>대화 지우기</button><p>같은 계정의 기기에서 이어서 대화해요.</p>
        </div>}
      </div>
    </div></header>
    {historyOpen&&<ChatHistory chat={chat} onClose={()=>{setHistoryOpen(false);historyButton.current?.focus();}}/>}
    <div className="ddok-chat-viewport">
    <div className="ddok-chat-thread" role="log" aria-label="대화 내용" aria-live="polite" aria-busy={busy}>
      {!messages.length&&!busy&&<div className="ddok-chat-welcome"><img className="ddok-chat-ai-logo" src={aiLogo} alt="똑 AI" width="90" height="90"/><h2>무엇을 도와줄까?</h2></div>}
      {messages.map((m,i)=><article key={i} className={`ddok-chat-message ddok-chat-message-${m.role}`} aria-label={m.role==='user'?'내 질문':'똑 AI 답변'}>{m.role==='user'?<p>{m.text}</p>:<Answer text={m.text}/>}{m.role==='assistant'&&<button className="ddok-chat-copy" aria-label="답변 복사" onClick={()=>void copy(m.text,i)}>{copied===i?<><Check size={17}/>복사했어요</>:<Copy size={17}/>}</button>}</article>)}
      {busy&&<><article className="ddok-chat-message ddok-chat-message-user"><p>{chat.photo?'[사진 첨부] ':''}{text.trim()||'사진 속 문제를 읽고 단계별로 풀어 줘.'}</p></article><p className="ddok-chat-thinking" role="status"><span/>질문을 살펴보고 있어요</p></>}
      <div ref={end}/>
    </div>
    {away&&messages.length>0&&<button className="ddok-chat-jump ddok-chat-icon" aria-label="최신 메시지로 이동" onClick={()=>{const t=end.current?.parentElement;if(t)t.scrollTop=t.scrollHeight;}}><ArrowDown size={19}/></button>}
    </div>
    <footer className="ddok-chat-footer">
      {chat.syncError&&<p className="ddok-chat-sync-warning" role="status">대화를 기기에 보관 중이에요. 서버 동기화에 실패해 연결과 권한을 확인해야 해요.</p>}
      {(shareSchedule||preferences.enabled)&&<div className="ddok-chat-context">{shareSchedule&&<button disabled={busy} onClick={()=>setShareSchedule(false)}>일정 참고 중<X size={12}/></button>}{preferences.enabled&&<button disabled={busy} onClick={()=>setPersonal(true)}>개인화 사용 중<SlidersHorizontal size={12}/></button>}</div>}
      {!!messages.length&&!busy&&!text&&!chat.photo&&<button className="ddok-chat-suggestions-toggle" aria-expanded={suggest} onClick={()=>setSuggest(v=>!v)}>{suggest?'추천 질문 접기':'추천 질문 보기'}</button>}
      {(!messages.length||suggest)&&!busy&&!text&&!chat.photo&&<ChatPromptCards disabled={busy} onSelect={value=>{setText(value);setSuggest(false);input.current?.focus();}}/>}
      {error&&<div className="ddok-chat-error" role="alert"><p>{error}</p><button aria-label="오류 안내 닫기" onClick={()=>setError('')}><X size={16}/></button></div>}
      {chat.creditBlocked&&<div className="max-h-56 overflow-y-auto mb-2"><RewardCreditsPanel uid={chat.uid||undefined} continueAnswer onConfirmed={chat.resumeAfterReward}/></div>}
      <ChatComposer textarea={input} chat={chat} isActive={isActive}/>
      <p className="ddok-chat-notice">질문·사진은 AI에 전송돼요 · 크레딧 사용 · 답변 확인 필수</p>
    </footer>
    {personal&&<ChatPersonalizationDialog value={preferences} onChange={updatePreferences} onReset={resetPreferences} onClose={()=>setPersonal(false)} darkMode={darkMode}/>}
  </section>;
}

// Render a small text-only subset. Never insert model HTML or fetch remote images.
function Answer({text}:{text:string}){
  return <div className="ddok-chat-answer">{text.split(/\r?\n/).map((line,i)=>{
    const heading=/^#{1,4}\s+/.test(line);
    const content=line.replace(/^#{1,4}\s+/,'').replace(/^[-*] /,'• ');
    return <div key={i} className={heading?'answer-heading':undefined}>{content.split(/(\*\*[^*]+\*\*)/g).map((part,j)=>j%2?<strong key={j}>{part.slice(2,-2)}</strong>:part)}</div>;
  })}</div>;
}
