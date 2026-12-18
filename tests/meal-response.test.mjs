import test from 'node:test';
import assert from 'node:assert/strict';
import {parseNeisMeals} from '../shared/mealResponse.ts';
test('NEIS provenance retains original allergy and nutrition information',()=>{
  const rows=parseNeisMeals({mealServiceDietInfo:[{}, {row:[{MMEAL_SC_NM:'중식',MLSV_YMD:'20261128',DDISH_NM:'두부(5)<br/>밥',NTR_INFO:'단백질',ORPLC_INFO:'국산',CAL_INFO:'600kcal'}]}]});
  assert.equal(rows[0].source,'NEIS');assert.equal(rows[0].menu,'두부(5)<br/>밥');assert.equal(rows[0].nutrition,'단백질');assert.equal('isSficSynced' in rows[0],false);
});
test('explicit no-data differs from network/service or malformed responses',()=>{
  assert.deepEqual(parseNeisMeals({RESULT:{CODE:'INFO-200'}}),[]);
  for(const data of [null,{},'<html>',{RESULT:{CODE:'ERROR-300'}},{mealServiceDietInfo:[{}, {row:{}}]},{mealServiceDietInfo:[{}, {row:[{}]}]}])assert.throws(()=>parseNeisMeals(data));
});
