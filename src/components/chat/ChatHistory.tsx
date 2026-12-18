import {useEffect,useRef} from 'react';
import {MessageSquare,SquarePen,X} from 'lucide-react';
import type {useStudyChat} from '../../hooks/useStudyChat';
export default function ChatHistory({chat,onClose}:{chat:ReturnType<typeof useStudyChat>;onClose:()=>void}){
  const panel=useRef<HTMLElement>(null);
  useEffect(()=>{panel.current?.querySelector<HTMLButtonElement>('button')?.focus();},[]);
  return <div className="ddok-chat-history-overlay" onClick={onClose}>
    <aside ref={panel} role="dialog" aria-modal="true" aria-label="이전 대화" className="ddok-chat-history" onClick={e=>e.stopPropagation()} onKeyDown={e=>{
      if(e.key==='Escape'){e.stopPropagation();onClose();}
      if(e.key==='Tab'){
        const list=panel.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)');
        if(!list?.length)return;
        const first=list[0],last=list[list.length-1];
        if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}
        else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}
      }
    }}>
      <div className="ddok-chat-history-title"><h2>대화 목록</h2><button className="ddok-chat-icon" aria-label="대화 목록 닫기" onClick={onClose}><X size={21}/></button></div>
      <button className="ddok-chat-history-new" onClick={()=>{chat.openConversation(null);onClose();}}><SquarePen size={19}/>새 채팅</button>
      <div className="ddok-chat-history-list">
        {chat.conversations.map(c=><button key={c.id} aria-current={chat.conversationId===c.id?'true':undefined} onClick={()=>{chat.openConversation(c.id);onClose();}}><MessageSquare size={17}/><span>{c.title}<small>{new Date(c.updatedAt).toLocaleDateString()}</small></span></button>)}
        {!chat.conversations.length&&<p>아직 저장된 대화가 없어요.</p>}
      </div>
      <p className="ddok-chat-history-note">{chat.syncError?'대화 동기화 실패 · 연결과 권한을 확인해 주세요.':chat.syncPending?'대화 동기화 중…':'같은 계정의 기기에서 이어서 대화해요.'}</p>
    </aside>
  </div>;
}
