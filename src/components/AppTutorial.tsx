import TutorialExercises from './TutorialExercises';
import {useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {ArrowLeft,ArrowRight,X} from 'lucide-react';
import {useScreenBack} from '../lib/screenBack';
import './AppTutorial.css';
export const tutorialSteps=[
 {tab:'home',mode:'tok',target:'[data-ui="nav-home"]',title:'오늘 할 일을 한눈에',body:'홈에서 오늘 일정과 할 일을 확인해요. 공부할 일을 등록하고, 끝낸 일은 체크해 보세요.'},
 {tab:'assessment',mode:'tok',target:'[data-ui="nav-assessment"]',title:'시험과 수행평가를 놓치지 않게',body:'수행평가에서 시험·과제의 날짜와 과목을 등록해요. 직접 입력하거나 사진으로 일정을 가져올 수 있어요.'},
 {tab:'practice',mode:'tok',target:'[data-ui="nav-practice"]',title:'발표를 준비하고 연습해요',body:'발표 대본을 만들고 저장하거나, 카메라와 마이크로 연습할 수 있어요. 녹화한 자료를 AI로 보내 피드백을 받아요. 권한은 실제 사용 시 요청해요.'},
 {tab:'study',mode:'tok',target:'[data-ui="nav-study"]',title:'막힐 땐 똑 AI에게',body:'질문을 입력하거나 사진을 첨부해요. 추천 카드는 질문을 채워 줄 뿐 바로 전송하지 않아요. 왼쪽 메뉴에서 이전 대화를 이어갈 수 있어요. 전송 시 Gemini에 내용이 전달되고 크레딧을 사용해요.'},
 {tab:'meal-today',mode:'kkorureuk',target:'[data-ui="header-mode-kkorureuk"]',title:'급식은 꼬르륵에서',body:'위쪽 꼬르륵 버튼을 누르면 등록한 학교의 급식을 확인할 수 있어요. 똑을 누르면 학습 홈으로 돌아와요.'},
 {tab:'profile',mode:'tok',target:'[data-ui="header-profile"]',title:'내 정보는 오른쪽 위에서',body:'프로필을 눌러 이름, 사진과 학교 정보를 바꿔요. 수정한 내용은 자동으로 저장돼요.'},
 {tab:'settings',mode:'tok',target:'[data-ui="nav-settings"]',title:'설정과 사용 안내를 모아뒀어요',body:'메뉴에서 알림, 크레딧과 구독, 약관을 확인해요. 사용 방법을 다시 보고 싶으면 여기서 ‘앱 사용법 다시 보기’를 눌러 주세요.'},
] as const;
export default function AppTutorial({onNavigate,onFinish}:{onNavigate:(mode:'tok'|'kkorureuk',tab:string)=>void;onFinish:()=>void}){
 const [completed,setCompleted]=useState<Record<number,boolean>>({});
 const [step,setStep]=useState(0),[rect,setRect]=useState<DOMRect|null>(null);
 const panel=useRef<HTMLElement>(null),navigate=useRef(onNavigate),finish=useRef(onFinish);
 navigate.current=onNavigate;finish.current=onFinish;
 const item=tutorialSteps[step];
 useScreenBack(()=>{if(step)setStep(n=>n-1);else finish.current();return true;},true,50);
 useEffect(()=>{
  navigate.current(item.mode,item.tab);
  const update=()=>setRect(document.querySelector(item.target)?.getBoundingClientRect()||null);
  const frame=requestAnimationFrame(update);
  window.addEventListener('resize',update);window.visualViewport?.addEventListener('resize',update);
  panel.current?.focus();
  const key=(e:KeyboardEvent)=>{if(e.key==='Escape'&&!document.querySelector('[data-tutorial-popup]'))finish.current();};
  window.addEventListener('keydown',key);
  return()=>{cancelAnimationFrame(frame);window.removeEventListener('resize',update);window.visualViewport?.removeEventListener('resize',update);window.removeEventListener('keydown',key);};
 },[step,item]);
 return createPortal(<div className="ddok-tutorial">
   <div className="ddok-tutorial-shade" aria-hidden="true"/>
   {rect&&<div className="ddok-tutorial-target" aria-hidden="true" style={{left:rect.left-5,top:rect.top-5,width:rect.width+10,height:rect.height+10}}/>}
   <section ref={panel} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="tutorial-title" className="ddok-tutorial-card" onKeyDown={e=>{
    if(e.key!=='Tab'||(e.target as HTMLElement).closest('[data-tutorial-popup]'))return;
    const buttons=panel.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)');
    if(!buttons?.length)return;
    const first=buttons[0],last=buttons[buttons.length-1];
    if(e.shiftKey&&(document.activeElement===first||document.activeElement===panel.current)){e.preventDefault();last.focus();}
    else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}
   }}>
     <div className="ddok-tutorial-top"><span>똑 시작 가이드 · {step+1} / {tutorialSteps.length}</span><button aria-label="튜토리얼 건너뛰기" onClick={onFinish}><X size={20}/></button></div>
     <h2 id="tutorial-title">{item.title}</h2><p>{item.body}</p>
     <p className="tutorial-practice-label">직접 해보기 · 실제 계정에 저장하지 않는 연습 모드</p>
     <TutorialExercises step={step} onDone={()=>setCompleted(previous=>({...previous,[step]:true}))}/>
     <p role="status" className="tutorial-task-status">{completed[step]?'체험 완료 · 다음으로 넘어갈 수 있어요.':'아래 체험을 마치면 다음 버튼이 활성화돼요.'}</p>
     <div className="ddok-tutorial-progress" aria-label={`전체 ${tutorialSteps.length}개 안내 중 ${step+1}번째`}>{tutorialSteps.map((_,i)=><span key={i} className={i===step?'current':''}/>)}</div>
     <div className="ddok-tutorial-controls"><button onClick={()=>setStep(n=>n-1)} disabled={!step}><ArrowLeft size={16}/>이전</button><button disabled={!completed[step]} className="tutorial-next" onClick={()=>step===tutorialSteps.length-1?onFinish():setStep(n=>n+1)}>{step===tutorialSteps.length-1?'똑 시작하기':'다음'}<ArrowRight size={16}/></button></div>
   </section>
 </div>,document.body);
}
