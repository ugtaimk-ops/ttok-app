import {CalendarDays,Lightbulb,BookOpen,ClipboardList} from 'lucide-react';
const cards=[
  {icon:CalendarDays,title:'공부 계획',prompt:'내가 공유한 시험·일정을 참고해서 오늘 할 공부를 세 가지 이내로 정리해 줘. 정보가 부족하면 공부 가능한 시간을 먼저 물어봐 줘.'},
  {icon:Lightbulb,title:'풀이 힌트',prompt:'이 문제를 스스로 풀 수 있도록 첫 힌트와 확인 질문을 하나씩 줘.\n\n문제: '},
  {icon:BookOpen,title:'개념 설명',prompt:'이 개념을 쉬운 예시와 함께 설명하고 마지막에 이해했는지 확인할 질문을 해 줘.\n\n개념: '},
  {icon:ClipboardList,title:'시험 문제',prompt:'아래 시험 범위에서 연습 문제 세 개를 내 줘. 정답은 내가 풀고 난 뒤에 해설해 줘.\n\n과목·범위: '},
];
export default function ChatPromptCards({onSelect,disabled}:{onSelect:(s:string)=>void;disabled:boolean}){
  return <div className="ddok-chat-prompts" role="group" aria-label="추천 질문 카드">{cards.map(c=><button key={c.title} disabled={disabled} onClick={()=>onSelect(c.prompt)}><c.icon size={17}/>{c.title}</button>)}</div>;
}
