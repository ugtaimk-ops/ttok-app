import {useScreenBack} from '../../lib/screenBack';
import {createPortal} from 'react-dom';
import type {ChatPersonalization} from '../../../shared/chatPersonalization';
export default function ChatPersonalizationDialog({value,onChange,onReset,onClose,darkMode}:{value:ChatPersonalization;onChange:(p:Partial<ChatPersonalization>)=>void;onReset:()=>void;onClose:()=>void;darkMode:boolean}){
  useScreenBack(()=>{onClose();return true;},true,100);
  const field='w-full p-3 mt-1 rounded-xl border border-slate-300 bg-transparent';
  return createPortal(<div className="fixed inset-0 z-[160] bg-black/40 flex items-center justify-center p-4" onClick={onClose}><section role="dialog" aria-modal="true" aria-label="AI 개인화 설정" onClick={e=>e.stopPropagation()} className={`max-h-[80dvh] overflow-y-auto rounded-3xl p-5 w-full max-w-md space-y-4 ${darkMode?'bg-slate-900 text-white':'bg-white text-slate-900'}`}>
    <div className="flex items-center justify-between"><h2 className="text-xl font-black">AI 개인화</h2><button aria-label="개인화 닫기" className="p-3" onClick={onClose}>✕</button></div>
    <p className="text-xs text-slate-500">이 계정의 설정을 이 기기에 저장해요. 개인화를 켜면 질문과 함께 AI에 보내요. 비밀번호·연락처 등 민감한 정보는 적지 마세요.</p>
    <label className="flex gap-2 items-center font-bold"><input type="checkbox" checked={value.enabled} onChange={e=>onChange({enabled:e.target.checked})}/>개인화 사용</label>
    <label className="block text-sm">나를 부를 이름<input className={field} value={value.nickname} maxLength={24} onChange={e=>onChange({nickname:e.target.value})}/></label>
    <label className="block text-sm">학습 목표·어려운 부분<textarea className={field} rows={2} value={value.goal} maxLength={200} onChange={e=>onChange({goal:e.target.value})}/></label>
    <div className="grid grid-cols-2 gap-3"><label className="text-sm">답변 길이<select className={field} value={value.length} onChange={e=>onChange({length:e.target.value as ChatPersonalization['length']})}><option value="short">짧게</option><option value="balanced">보통</option><option value="detailed">자세하게</option></select></label>
    <label className="text-sm">말투<select className={field} value={value.tone} onChange={e=>onChange({tone:e.target.value as ChatPersonalization['tone']})}><option value="friendly">친근하게</option><option value="plain">담백하게</option><option value="formal">정중하게</option></select></label></div>
    <label className="block text-sm">설명 난이도<select className={field} value={value.level} onChange={e=>onChange({level:e.target.value as ChatPersonalization['level']})}><option value="basic">기초부터</option><option value="standard">보통</option><option value="advanced">심화까지</option></select></label>
    <label className="flex gap-2 text-sm"><input type="checkbox" checked={value.hintFirst} onChange={e=>onChange({hintFirst:e.target.checked})}/>문제는 힌트부터 알려주기</label>
    <label className="block text-sm">답변할 때 기억할 점<textarea className={field} rows={3} maxLength={1000} value={value.instructions} onChange={e=>onChange({instructions:e.target.value})} placeholder="예: 수학 용어를 쓰면 뜻도 함께 설명해 줘"/></label>
    <p className="text-xs text-slate-500">자동 저장돼요. 이전 대화 전체를 기억하거나 다른 앱의 정보를 자동 수집하는 기능은 아니에요.</p>
    <button className="text-sm text-slate-500 underline" onClick={onReset}>개인화 초기화</button>
  </section></div>,document.body);
}
