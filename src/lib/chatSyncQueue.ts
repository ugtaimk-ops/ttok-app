import type {Conversation} from './chatHistoryStorage';
const sameEdit=(a:Conversation,b:Conversation)=>a.updatedAt===b.updatedAt&&a.deleted===b.deleted&&JSON.stringify(a.messages)===JSON.stringify(b.messages);
export function mergeRemoteConversations(local:Conversation[],remote:Conversation[]){
  const merged=new Map(remote.map(c=>[c.id,c]));
  for(const c of local)if(c.pending)merged.set(c.id,c);
  return [...merged.values()].sort((a,b)=>b.updatedAt-a.updatedAt);
}
export function acknowledgeConversation(items:Conversation[],sent:Conversation,saved:Conversation,remote:Conversation[]=[]){
  const current=items.find(c=>c.id===sent.id);
  if(!current)return items;
  const next=sameEdit(current,sent)?saved:{...current,id:saved.id,revision:saved.revision,pending:true};
  const merged=new Map([...items.filter(c=>c.id!==sent.id&&c.id!==saved.id),next].map(c=>[c.id,c]));
  if(saved.id!==sent.id){
    const original=remote.find(c=>c.id===sent.id);
    if(original)merged.set(original.id,original);
  }
  return [...merged.values()].sort((a,b)=>b.updatedAt-a.updatedAt);
}
export function nextPendingConversation(items:Conversation[],retryAfter:Map<string,number>,now=Date.now()){
  return items.find(c=>c.pending&&(retryAfter.get(c.id)||0)<=now);
}
