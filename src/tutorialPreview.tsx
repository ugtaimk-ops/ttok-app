import {useState} from 'react';
import {createRoot} from 'react-dom/client';
import AppTutorial from './components/AppTutorial';
import BottomNavigationBar from './components/BottomNavigationBar';
import './index.css';
function Preview(){
 const [open,setOpen]=useState(true),[mode,setMode]=useState<'tok'|'kkorureuk'>('tok'),[tab,setTab]=useState('home');
 return <div style={{minHeight:'100dvh',background:'#f7f9fc',padding:20}}>
 <header style={{display:'flex',gap:10,justifyContent:'space-between'}}><button data-ui="header-mode-kkorureuk" onClick={()=>setMode('kkorureuk')}>꼬르륵</button><button data-ui="header-profile" onClick={()=>setTab('profile')}>프로필</button></header>
 <main style={{paddingTop:40}}><h1>튜토리얼 화면 검토</h1><p>{mode==='tok'?{home:'홈',assessment:'수행평가',practice:'발표연습',study:'똑 AI',profile:'프로필',settings:'메뉴'}[tab as 'home']:'오늘 급식'}</p><p>기존 계정이나 데이터를 변경하지 않는 UI 검토 화면입니다.</p><button onClick={()=>setOpen(true)}>튜토리얼 다시 보기</button></main>
 <BottomNavigationBar serviceMode={mode} currentTab={tab} darkMode={false} onChangeTab={setTab}/>
 {open&&<AppTutorial onNavigate={(m,t)=>{setMode(m);setTab(t);}} onFinish={()=>{setOpen(false);setMode('tok');setTab('home');}}/>}
 </div>;
}
createRoot(document.getElementById('root')!).render(<Preview/>);
