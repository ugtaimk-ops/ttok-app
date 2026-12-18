export const TUTORIAL_VERSION=1;
export const tutorialKey=(uid:string)=>`ttok:tutorial:v${TUTORIAL_VERSION}:${uid}`;
export function needsTutorial(storage:Pick<Storage,'getItem'>,uid:string){
  try{return !!uid&&storage.getItem(tutorialKey(uid))!=='done';}catch{return !!uid;}
}
