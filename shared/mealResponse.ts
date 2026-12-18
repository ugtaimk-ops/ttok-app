export function parseNeisMeals(data:any) {
  const code=data?.RESULT?.CODE;
  if(code==='INFO-200')return [];
  if(code&&code!=='INFO-000')throw Error('NEIS_UPSTREAM_ERROR');
  const rows=data?.mealServiceDietInfo?.[1]?.row;
  if(!Array.isArray(rows))throw Error('NEIS_INVALID_RESPONSE');
  return rows.map((row:any)=>{
    if(!row||typeof row.MMEAL_SC_NM!=='string'||typeof row.MLSV_YMD!=='string'||!/^\d{8}$/.test(row.MLSV_YMD)||typeof row.DDISH_NM!=='string'||!row.DDISH_NM.trim())throw Error('NEIS_INVALID_ROW');
    return {mealType:row.MMEAL_SC_NM,date:row.MLSV_YMD,menu:row.DDISH_NM,
      calories:typeof row.CAL_INFO==='string'?row.CAL_INFO:'',nutrition:typeof row.NTR_INFO==='string'?row.NTR_INFO:'',origin:typeof row.ORPLC_INFO==='string'?row.ORPLC_INFO:'',source:'NEIS' as const};
  });
}
