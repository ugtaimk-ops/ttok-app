import type {ChatMessage} from './chatModes';
export type Conversation={id:string;title:string;updatedAt:number;messages:ChatMessage[];revision?:number;pending?:boolean;deleted?:boolean};
export function readConversations(storage:Pick<Storage,'getItem'>,uid:string|null):Conversation[]{
  if(!uid)return [];
  try {
    const raw=storage.getItem(`ttok:conversations:${uid}`);
    const validMessages=(value:unknown):value is ChatMessage[]=>Array.isArray(value)&&value.length<=40&&value.every(m=>m&&['user','assistant'].includes(m.role)&&typeof m.text==='string'&&m.text.length<=16000);
    if(raw!==null){
      const parsed:unknown=JSON.parse(raw);
      return Array.isArray(parsed)?parsed.filter((c):c is Conversation=>c&&typeof c.id==='string'&&typeof c.title==='string'&&Number.isFinite(c.updatedAt)&&validMessages(c.messages)):[];
    }
    const old:unknown=JSON.parse(storage.getItem(`ttok:chat:${uid}`)||'[]');
    if(validMessages(old)&&old.length)return [{id:'legacy',title:old.find(m=>m.role==='user')?.text.slice(0,60)||'이전 대화',updatedAt:Date.now(),messages:old}];
  }catch{/* Keep unreadable storage intact. */}
  return [];
}
