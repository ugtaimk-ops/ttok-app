import {test} from 'node:test';
import assert from 'node:assert/strict';
import {verifyAndroidAdBuild} from '../scripts/verify-ad-build-config.mjs';

test('release ads require an explicit enable flag and a real app ID',()=>{
  assert.deepEqual(verifyAndroidAdBuild({}),{enabled:false});
  assert.deepEqual(verifyAndroidAdBuild({VITE_ADS_ENABLED:'false'}),{enabled:false});
  for(const id of ['', 'ca-app-pub-3940256099942544~3347511713','ca-app-pub-1234567890123456/1234567890'])
    assert.throws(()=>verifyAndroidAdBuild({VITE_ADS_ENABLED:'true',ADMOB_APP_ID_ANDROID:id}));
  assert.throws(()=>verifyAndroidAdBuild({VITE_ADS_ENABLED:'yes'}));
  assert.deepEqual(verifyAndroidAdBuild({VITE_ADS_ENABLED:'true',ADMOB_APP_ID_ANDROID:'ca-app-pub-1234567890123456~1234567890'}),{enabled:true});
});
