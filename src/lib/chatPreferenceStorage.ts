import {DEFAULT_PERSONALIZATION,validPersonalization,type ChatPersonalization} from '../../shared/chatPersonalization';
type Store=Pick<Storage,'getItem'|'setItem'|'removeItem'>;
export function readChatPreferences(storage:Store,uid:string|null):ChatPersonalization {
  try{const value=uid&&JSON.parse(storage.getItem(`ttok:chat-preferences:${uid}`)||'null');if(validPersonalization(value))return value;}catch{/* Use defaults for damaged or unavailable storage. */}
  return {...DEFAULT_PERSONALIZATION};
}
export function writeChatPreferences(storage:Store,uid:string,value:ChatPersonalization){
  if(!uid||!validPersonalization(value))return;
  storage.setItem(`ttok:chat-preferences:${uid}`,JSON.stringify(value));
}
export function clearChatAccountData(storage:Store,uid:string){
  if(!uid)return;
  storage.removeItem(`ttok:chat-preferences:${uid}`);storage.removeItem(`ttok:chat:${uid}`);storage.removeItem(`ttok:conversations:${uid}`);
}
