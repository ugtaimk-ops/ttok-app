import {pathToFileURL} from 'node:url';

export function verifyAndroidAdBuild(env) {
  const flag=env.VITE_ADS_ENABLED || 'false';
  if(!['true','false'].includes(flag))throw Error('VITE_ADS_ENABLED must be true or false');
  if(flag!=='true')return {enabled:false};
  const id=env.ADMOB_APP_ID_ANDROID || '';
  if(!/^ca-app-pub-\d{16}~\d{10}$/.test(id)||id.startsWith('ca-app-pub-3940256099942544~'))
    throw Error('Enabled release ads require your real Android AdMob app ID');
  return {enabled:true};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{const result=verifyAndroidAdBuild(process.env);console.log(result.enabled?'Android AdMob app ID verified':'Native ads remain disabled');}
  catch(error){console.error(error.message);process.exitCode=1;}
}
