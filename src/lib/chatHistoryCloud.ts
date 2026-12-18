import {collection,doc,onSnapshot,runTransaction} from 'firebase/firestore';
import type {Firestore} from 'firebase/firestore';
import type {Conversation} from './chatHistoryStorage';
export function watchChatHistory(db:Firestore,uid:string,receive:(items:Conversation[])=>void,fail:()=>void){
  return onSnapshot(collection(db,'users',uid,'chatConversations'),snapshot=>{
    if(snapshot.metadata.fromCache)return;
    receive(snapshot.docs.map(d=>({...d.data(),id:d.id,pending:false} as Conversation)));
  },fail);
}
export async function uploadConversation(db:Firestore,uid:string,item:Conversation){
  if(new TextEncoder().encode(JSON.stringify(item)).length>900000)throw new Error('CHAT_TOO_LARGE');
  return runTransaction(db,async tx=>{
    const target=doc(db,'users',uid,'chatConversations',item.id);
    const old=await tx.get(target);
    const remote=old.data();
    if(remote?.deleted && (item.deleted || !item.pending))return {...remote,id:item.id,pending:false} as Conversation;
    if(remote && !remote.deleted && remote.title===item.title && remote.deleted===(item.deleted||false)
      && JSON.stringify(remote.messages)===JSON.stringify(item.messages))
      return {...remote,id:item.id,pending:false} as Conversation;
    const revision=old.exists()?old.data().revision:0;
    // Another device edited this conversation. Preserve both branches.
    const conflict=old.exists()&&(remote?.deleted||revision!==(item.revision||0));
    const id=conflict&&!item.deleted?crypto.randomUUID():item.id;
    const data={title:remote?.deleted&&!item.deleted?(item.title.slice(0,55)+' · 복구'):item.title,updatedAt:item.updatedAt,messages:item.messages,
      deleted:item.deleted||false,revision:id!==item.id?1:revision+1};
    tx.set(id===item.id?target:doc(db,'users',uid,'chatConversations',id),data);
    return {...data,id,pending:false} as Conversation;
  });
}
