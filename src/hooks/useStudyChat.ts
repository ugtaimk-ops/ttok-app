import {acknowledgeConversation,mergeRemoteConversations,nextPendingConversation} from '../lib/chatSyncQueue';
import {watchChatHistory,uploadConversation} from '../lib/chatHistoryCloud';
import {readConversations,type Conversation} from '../lib/chatHistoryStorage';
import { useChatPersonalization } from './useChatPersonalization';
import { useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, onIdTokenChanged } from 'firebase/auth';
import { Camera, CameraResultType, CameraSource } from '@capacitor/camera';
import { Capacitor } from '@capacitor/core';
import { auth, db } from '../lib/firebase';
import { robustFetch } from '../lib/api';
import { prepareAiImage } from '../lib/prepareAiImage';
import type { ScheduleItem, TodoItem } from '../types';
import type { ChatMessage as Message, ChatPhoto as Photo } from '../lib/chatModes';

export function useStudyChat({isActive,schedules,todos}: {isActive:boolean;schedules:ScheduleItem[];todos:TodoItem[]}) {
  const [uid, setUid] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [conversations,setConversations]=useState<Conversation[]>([]);
  const [syncError,setSyncError]=useState(false);
  const syncing=useRef(false);
  const remoteHistory=useRef<Conversation[]>([]);
  const retryAfter=useRef(new Map<string,number>());
  const [tokenVersion,setTokenVersion]=useState(0);
  const identity=useRef(0);
  const [syncTick,setSyncTick]=useState(0);
  const [conversationId,setConversationId]=useState<string|null>(null);
  const [text, setText] = useState('');
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [creditBlocked,setCreditBlocked]=useState(false);
  const blockedDraft=useRef<{text:string;photo:Photo|null}|null>(null);
  const [loadingPhoto, setLoadingPhoto] = useState(false);
  const [shareSchedule, setShareSchedule] = useState(false);
  const {preferences,update:updatePreferences,reset:resetPreferences}=useChatPersonalization(uid);
  const controller = useRef<AbortController | null>(null);
  const generation = useRef(0);
  const file = useRef<HTMLInputElement>(null);
  const capture = useRef<HTMLInputElement>(null);
  const end = useRef<HTMLDivElement>(null);

  useEffect(()=>onIdTokenChanged(auth,()=>setTokenVersion(n=>n+1)),[]);
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, user => {
      identity.current++;retryAfter.current.clear();remoteHistory.current=[];
      generation.current++;
      setCreditBlocked(false);blockedDraft.current=null;
      controller.current?.abort();
      setBusy(false); setLoadingPhoto(false); setError(''); setText(''); setPhoto(null); setShareSchedule(false);
      setUid(user?.uid || null);
      const saved=readConversations(localStorage,user?.uid||null);
      setSyncError(false);
      setConversations(saved.map(c=>({...c,pending:c.pending||!c.revision})));
      setConversationId(saved.find(c=>!c.deleted)?.id||null);
      setMessages(saved.find(c=>!c.deleted)?.messages||[]);
    });
    return () => { unsubscribe(); identity.current++; generation.current++; controller.current?.abort(); };
  }, []);

  useEffect(() => {
    if(uid && auth.currentUser?.uid===uid) try {
      localStorage.setItem(`ttok:conversations:${uid}`,JSON.stringify(conversations));
    } catch {setError('기기 저장 공간이 부족해 대화 기록을 저장하지 못했어요.');}
  },[conversations,uid]);
  useEffect(()=>{
    if(!uid)return;
    let active=true;
    const stop=watchChatHistory(db,uid,remote=>{
      if(!active||auth.currentUser?.uid!==uid)return;
      setSyncError(false);
      remoteHistory.current=remote;
      setConversations(local=>mergeRemoteConversations(local,remote));
    },()=>{if(active)setSyncError(true);});
    const timer=setInterval(()=>setSyncTick(n=>n+1),15000);
    return ()=>{active=false;stop();clearInterval(timer);};
  },[uid,tokenVersion]);
  useEffect(()=>{
    const pending=nextPendingConversation(conversations,retryAfter.current);
    if(!uid||!pending||syncing.current||auth.currentUser?.uid!==uid)return;
    const owner=uid;
    const version=identity.current;
    syncing.current=true;
    void uploadConversation(db,uid,pending).then(saved=>{
      if(version!==identity.current||auth.currentUser?.uid!==owner)return;
      setSyncError(false);
      retryAfter.current.delete(pending.id);
      setConversations(items=>acknowledgeConversation(items,pending,saved,remoteHistory.current));
      setConversationId(id=>id===pending.id?saved.id:id);
    }).catch(()=>{
      if(version===identity.current&&auth.currentUser?.uid===owner){
        retryAfter.current.set(pending.id,Date.now()+30_000);setSyncError(true);
      }
    }).finally(()=>{syncing.current=false;setSyncTick(n=>n+1);});
  },[uid,conversations,syncTick]);
  useEffect(()=>{
    if(busy)return;
    const current=conversations.find(c=>c.id===conversationId);
    if(current?.deleted){setConversationId(null);setMessages([]);}
    else if(current)setMessages(current.messages);
  },[conversations,conversationId,busy]);
  // Scroll only the conversation, never its enclosing tab or preview page.
  useEffect(() => {
    const thread = end.current?.parentElement;
    if (!isActive || !thread) return;
    const last = end.current?.previousElementSibling;
    const offset = last instanceof HTMLElement && last.classList.contains('ddok-chat-message-assistant')
      ? last.getBoundingClientRect().top - thread.getBoundingClientRect().top + thread.scrollTop - 14
      : thread.scrollHeight;
    thread.scrollTop = messages.length || busy ? offset : 0;
  }, [messages, busy, isActive]);

  async function attach(selected?: File) {
    if (!selected) return;
    const version = generation.current;
    setLoadingPhoto(true); setError('');
    try {
      const prepared = await prepareAiImage(selected);
      if (version === generation.current) setPhoto(prepared);
    } catch (e) { if (version === generation.current) setError(e instanceof Error ? e.message : '사진을 읽지 못했어요.'); }
    finally { if (version === generation.current) setLoadingPhoto(false); }
  }

  async function takePhoto() {
    if (!Capacitor.isNativePlatform()) { capture.current?.click(); return; }
    const version = generation.current;
    try {
      const result = await Camera.getPhoto({ source: CameraSource.Camera, resultType: CameraResultType.Uri, quality: 85, width: 2048, height: 2048 });
      if (result.webPath && version === generation.current) {
        const blob = await (await fetch(result.webPath)).blob();
        await attach(new File([blob], 'camera.jpg', { type: blob.type || 'image/jpeg' }));
      }
    } catch (e) {
      if (version === generation.current && !/cancel/i.test(String(e))) setError('카메라 권한을 확인하고 다시 촬영해 주세요.');
    }
  }

  async function send() {
    if (busy || loadingPhoto || (!text.trim() && !photo)) return;
    if (!uid || auth.currentUser?.uid!==uid) { setError('로그인 상태를 확인한 뒤 질문해 주세요.'); return; }
    const version = generation.current;
    const message = text.trim() || '사진 속 문제를 읽고 단계별로 풀어 줘.';
    // Keep only a bounded recent context. Photos are never persisted in local storage.
    let history = messages.slice(-12).map(m => ({ ...m, text: m.text.slice(0, 8000) }));
    while (history.reduce((n, m) => n + m.text.length, 0) > 24000) history.shift();
    const abort = new AbortController(); controller.current = abort;
    setBusy(true); setError('');
    try {
      const response = await robustFetch('/api/chat', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: abort.signal,
        body: JSON.stringify({ message, history, expectedUid:uid, personalization: preferences.enabled ? preferences : undefined,
          context: shareSchedule ? JSON.stringify({ today: new Date().toLocaleDateString('sv-SE'),
            schedules: schedules.filter(s => s.date >= new Date().toLocaleDateString('sv-SE')).sort((a,b) => a.date.localeCompare(b.date)).slice(0,15).map(s => ({ title:s.title.slice(0,120), date:s.date.slice(0,20), subject:s.subject.slice(0,50), type:s.type })),
            todos: todos.filter(t => !t.completed).slice(0,15).map(t => ({ text:t.text.slice(0,120), dueDate:t.dueDate.slice(0,20), subject:t.subject?.slice(0,50) })),
          }) : undefined,
          imageBase64: photo?.base64, mimeType: photo?.mimeType }),
      });
      const data = await response.json();
      if (!response.ok){if(data.code==='INSUFFICIENT_CREDITS'&&version===generation.current){setCreditBlocked(true);blockedDraft.current={text,photo};}throw new Error(data.error || '답변을 받지 못했어요.');}
      if (typeof data.reply !== 'string' || !data.reply.trim()) throw new Error('답변을 받지 못했어요.');
      if (version !== generation.current) return;
      const next=[...messages,{role:'user',text:photo?`[사진 첨부] ${message}`:message},{role:'assistant',text:data.reply}].slice(-40) as Message[];
      const id=conversationId||crypto.randomUUID();
      const now=Date.now();
      setConversationId(id);
      setMessages(next);
      setConversations(previous=>[{id,pending:true,revision:previous.find(c=>c.id===id)?.revision||0,title:previous.find(c=>c.id===id)?.title||message.slice(0,60),updatedAt:now,messages:next},...previous.filter(c=>c.id!==id)]);

      setText(''); setPhoto(null);
      setCreditBlocked(false);blockedDraft.current=null;
    } catch (e) {
      if (version === generation.current) setError(abort.signal.aborted ? '답변 요청을 중단했어요. 이미 처리된 요청은 크레딧이 사용될 수 있어요.' : e instanceof Error ? e.message : '잠시 후 다시 시도해 주세요.');
    } finally { if (version === generation.current) { setBusy(false); controller.current = null; } }
  }

  function clearConversation() {
    if (busy || !window.confirm('이 대화를 모든 기기에서 지울까요?')) return;
    setConversations(previous=>previous.map(c=>c.id===conversationId?{...c,deleted:true,pending:true,messages:[],updatedAt:Date.now()}:c));
    setConversationId(null);
    generation.current++; setLoadingPhoto(false); setMessages([]); setPhoto(null); setText(''); setError('');setCreditBlocked(false);blockedDraft.current=null;
  }
  function openConversation(id:string|null){
    if(id && !conversations.some(c=>c.id===id))return;
    if(id===conversationId && id)return;
    if((text.trim()||photo||busy)&&!window.confirm('작성 중인 질문이나 답변 요청을 닫고 이동할까요?'))return;
    generation.current++;controller.current?.abort();controller.current=null;
    setBusy(false);setLoadingPhoto(false);setCreditBlocked(false);blockedDraft.current=null;
    setConversationId(id);setMessages(conversations.find(c=>c.id===id)?.messages||[]);
    setText('');setPhoto(null);setError('');
  }
  function resumeAfterReward(){if(blockedDraft.current?.text!==text||blockedDraft.current?.photo!==photo){setError('질문이 변경됐어요. 확인한 뒤 보내기를 눌러 주세요.');return;}void send();}
  return {syncError,syncPending:conversations.some(c=>c.pending),conversations:conversations.filter(c=>!c.deleted),conversationId,openConversation,uid,creditBlocked,resumeAfterReward,messages,text,setText,photo,setPhoto,busy,error,setError,loadingPhoto,shareSchedule,setShareSchedule,preferences,updatePreferences,resetPreferences,file,capture,end,attach,takePhoto,send,clearConversation,stop:()=>controller.current?.abort()};
}
