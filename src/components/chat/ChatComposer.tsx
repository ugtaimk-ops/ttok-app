import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {ArrowUp,Camera,ImagePlus,Plus,Square,X} from 'lucide-react';
import type {useStudyChat} from '../../hooks/useStudyChat';
import {useScreenBack} from '../../lib/screenBack';
export default function ChatComposer({chat,isActive,textarea}:{textarea:React.RefObject<HTMLTextAreaElement|null>;chat:ReturnType<typeof useStudyChat>;isActive:boolean}){
  const {text,setText,photo,setPhoto,busy,loadingPhoto,file,capture,attach,takePhoto,send,stop}=chat;
  const [open,setOpen]=useState(false),anchor=useRef<HTMLDivElement>(null);
  useScreenBack(()=>{setOpen(false);return true;},isActive&&open,90);
  useEffect(()=>{if(!isActive||busy)setOpen(false);},[isActive,busy]);
  useLayoutEffect(()=>{const el=textarea.current;if(el){el.style.height='0px';el.style.height=`${Math.min(el.scrollHeight,144)}px`;}},[text,isActive,busy]);
  useEffect(()=>{if(!open)return;const close=(e:PointerEvent)=>{if(!anchor.current?.contains(e.target as Node))setOpen(false);};document.addEventListener('pointerdown',close);return()=>document.removeEventListener('pointerdown',close);},[open]);
  return <div className="ddok-chat-composer" onKeyDown={e=>{if(e.key==='Escape')setOpen(false);}}>
    {photo&&!busy&&<div className="ddok-chat-photo"><img alt="첨부한 질문 사진" src={`data:${photo.mimeType};base64,${photo.base64}`}/><button aria-label="사진 제거" disabled={busy} onClick={()=>setPhoto(null)}><X size={14}/></button></div>}
    <textarea ref={textarea} aria-label="AI에게 질문하기" placeholder={busy?'답변 작성 중…':loadingPhoto?'사진 준비 중…':'똑 AI에게 물어보세요'} rows={1} maxLength={4000} value={busy?'':text} disabled={busy} onChange={e=>setText(e.target.value)} onKeyDown={e=>{
      // Mobile Enter inserts a line break. Do not send a composing Korean syllable.
      if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing&&e.keyCode!==229&&window.matchMedia('(hover: hover) and (pointer: fine)').matches){e.preventDefault();void send();}
    }}/>
    <div className="ddok-chat-menu-anchor" ref={anchor} style={{order:-1}}>
      <button className="ddok-chat-icon" aria-label="사진 첨부 메뉴" aria-expanded={open} disabled={busy||loadingPhoto} onClick={()=>setOpen(v=>!v)}><Plus size={23}/></button>
      {open&&<div className="ddok-chat-popover ddok-chat-attachments" role="region" aria-label="사진 첨부 방법"><button onClick={()=>{setOpen(false);file.current?.click();}}><ImagePlus size={19}/>사진 선택</button><button onClick={()=>{setOpen(false);void takePhoto();}}><Camera size={19}/>사진 촬영</button></div>}
    </div>
    {busy?<button className="ddok-chat-send" aria-label="답변 중단" onClick={stop}><Square size={16} fill="currentColor"/></button>:!text.trim()&&!photo?<button className="ddok-chat-icon ddok-chat-camera" aria-label="바로 촬영" disabled={loadingPhoto} onClick={()=>void takePhoto()}><Camera size={22}/></button>:<button className="ddok-chat-send" aria-label="질문 보내기" disabled={loadingPhoto||(!text.trim()&&!photo)} onClick={()=>void send()}><ArrowUp size={23}/></button>}
    <input type="file" accept="image/*" ref={file} hidden onChange={e=>{void attach(e.target.files?.[0]);e.target.value='';}}/>
    <input type="file" accept="image/*" capture="environment" ref={capture} hidden onChange={e=>{void attach(e.target.files?.[0]);e.target.value='';}}/>
  </div>;
}
