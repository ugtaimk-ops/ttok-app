import {useState} from 'react';
import ScheduleFields from './ScheduleFields';
import CalendarDatePicker from './CalendarDatePicker';
import ChatPromptCards from './chat/ChatPromptCards';
import DefaultAvatar from './DefaultAvatar';
export default function TutorialExercises({step,onDone}:{step:number;onDone:()=>void}){
 const [title,setTitle]=useState(''),[subject,setSubject]=useState(''),[time,setTime]=useState('');
 const [kind,setKind]=useState<'assessment'|'exam'|'study'|'homework'>('study');
 const [saved,setSaved]=useState(''),[exam,setExam]=useState(''),[meal,setMeal]=useState('');
 const [script,setScript]=useState(''),[size,setSize]=useState(18),[chat,setChat]=useState('');
 const [name,setName]=useState(''),[confirmedName,setConfirmedName]=useState(''),[notify,setNotify]=useState(false);
 if(step===0)return <div className="tutorial-exercise"><form onSubmit={e=>{e.preventDefault();if(!title.trim()||!subject.trim())return;setSaved(title.trim());onDone();}}>
   <ScheduleFields title={title} subject={subject} time={time} type={kind} onTitle={setTitle} onSubject={setSubject} onTime={setTime} onType={setKind} darkMode={false}/>
 </form>{saved&&<p role="status" className="tutorial-exercise-result">연습 일정 등록됨 · {saved} · {subject} {time}</p>}</div>;
 if(step===1)return <div className="tutorial-exercise"><CalendarDatePicker value={exam} onChange={v=>{setExam(v);onDone();}} darkMode={false} ariaLabel="연습 시험 날짜" dialogZIndex={650}/>{exam&&<p role="status">연습 시험일 · {exam}</p>}</div>;
 if(step===2)return <div className="tutorial-exercise"><textarea aria-label="연습 발표 대본" placeholder="연습할 발표 첫 문장을 직접 써 보세요." value={script} onChange={e=>setScript(e.target.value)} maxLength={1000}/><div className="tutorial-size-buttons">{[14,18,24].map((v,i)=><button key={v} type="button" aria-pressed={size===v} onClick={()=>{setSize(v);if(script.trim())onDone();}}>{['작게','중간','크게'][i]}</button>)}</div><p style={{fontSize:size}}>{script||'대본을 쓰고 글자 크기를 골라 보세요.'}</p></div>;
 if(step===3)return <div className="tutorial-exercise"><ChatPromptCards disabled={false} onSelect={setChat}/><textarea aria-label="연습 AI 질문" value={chat} onChange={e=>setChat(e.target.value)} placeholder="추천 카드를 누르고 질문을 완성해 보세요." maxLength={4000}/><button className="tutorial-practice-submit" type="button" disabled={!chat.trim()} onClick={onDone}>질문 입력 연습 완료</button><small>질문을 전송하지 않아 크레딧을 사용하지 않아요.</small></div>;
 if(step===4)return <div className="tutorial-exercise"><CalendarDatePicker value={meal} onChange={v=>{setMeal(v);onDone();}} darkMode={false} ariaLabel="연습 급식 날짜" dialogZIndex={650}/><p>{meal?'선택한 조회 날짜 · '+meal:'급식을 확인할 날짜를 직접 골라 보세요.'}</p><small>이 연습에서는 실제 급식을 조회하지 않아요.</small></div>;
 if(step===5)return <div className="tutorial-exercise"><label>연습 프로필 이름<input aria-label="연습 프로필 이름" value={name} onChange={e=>setName(e.target.value)} maxLength={24} placeholder="불리고 싶은 이름"/></label><button className="tutorial-practice-submit" disabled={!name.trim()} onClick={()=>{setConfirmedName(name.trim());onDone();}}>프로필에 반영해 보기</button>{confirmedName&&<div className="tutorial-profile-result"><DefaultAvatar/><strong>{confirmedName}</strong></div>}</div>;
 return <div className="tutorial-exercise"><div className="tutorial-notify-row"><span>연습 알림</span><button type="button" role="switch" aria-label="연습 알림" aria-checked={notify} onClick={()=>{setNotify(v=>!v);onDone();}} className={'tutorial-notify-switch '+(notify?'on':'')}><span/></button></div><p>{notify?'연습 알림 켜짐':'연습 알림 꺼짐'}</p><small>기기의 실제 알림 설정과 권한은 바뀌지 않아요.</small></div>;
}
