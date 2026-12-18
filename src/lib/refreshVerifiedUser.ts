type VerificationUser={emailVerified:boolean;reload:()=>Promise<void>;getIdToken:(forceRefresh:boolean)=>Promise<string>};
export async function refreshVerifiedUser(user:VerificationUser,isCurrent:()=>boolean):Promise<boolean>{
  await user.reload();
  if(!isCurrent()||!user.emailVerified)return false;
  await user.getIdToken(true);
  return isCurrent()&&user.emailVerified;
}
