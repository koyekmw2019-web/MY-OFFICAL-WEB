// Production fingerprint must be independently confirmed from the dashboard.
// All runtime access is read-only and bound to this endpoint before pool connect.
import { timingSafeEqual } from 'node:crypto';
import { endpointParts,endpointFingerprint } from './listening-db-fingerprint.mjs';
export const EXPECTED_QA='cb903d57cd16fccbe24088604e19715ad06704e530454a32d52e6869bc8fd870';
export function assertMainEndpoint(raw,expected){
 if(typeof expected!=='string'||!/^[a-f0-9]{64}$/.test(expected)||expected===EXPECTED_QA)throw Error('production_database_not_confirmed');
 const actual=endpointFingerprint(endpointParts(raw));
 if(!timingSafeEqual(Buffer.from(actual,'hex'),Buffer.from(expected,'hex')))throw Error('production_database_not_confirmed');
}
export const ENTITLEMENT_SQL=`SELECT
 (SELECT MAX(EXTRACT(EPOCH FROM ((expire_date+1)::timestamp AT TIME ZONE 'Asia/Tokyo'))*1000)
  FROM public.exam_students WHERE linked_user_id=$1 AND status='active'
   AND (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tokyo')::date BETWEEN class_start AND expire_date) AS student_until,
 (SELECT MAX(EXTRACT(EPOCH FROM expires_at)*1000)
  FROM public.exam_paid_access WHERE user_id=$1 AND starts_at<=NOW() AND expires_at>NOW()) AS paid_until,
 (EXISTS(SELECT 1 FROM public.exam_students WHERE linked_user_id=$1 AND expire_date<(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tokyo')::date)
  OR EXISTS(SELECT 1 FROM public.exam_paid_access WHERE user_id=$1 AND expires_at<=NOW())) AS expired`;
export function interpretEntitlement(result,now){
 if(!result)throw Error('entitlement_unavailable');
 const ends=[result.student_until,result.paid_until].filter(v=>v!==null&&v!==undefined).map(Number);
 if(ends.some(v=>!Number.isFinite(v)))throw Error('entitlement_unavailable');
 const until=ends.length?Math.max(...ends):null;
 return {authenticated:true,until,expired:result.expired===true||until!==null&&until<=now};
}
export async function mainEntitlement({getConnectionString,getDatabase,expectedFingerprint},user,now=Date.now()){
 if(!user?.id)return {authenticated:false};
 const raw=await getConnectionString();assertMainEndpoint(raw,expectedFingerprint);
 const db=getDatabase(); // No socket/query before both endpoint checks.
 if(db.connectionString!==raw)throw Error('production_database_binding_changed');
 const pool=db.pool;let client,begun=false,discard=true;
 try{
  client=await pool.connect();
  if((await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY')).command!=='BEGIN')throw Error('read_only_not_confirmed');
  begun=true;
  await client.query("SET LOCAL lock_timeout = '2000ms'");
  await client.query("SET LOCAL statement_timeout = '5000ms'");
  await client.query("SET LOCAL idle_in_transaction_session_timeout = '10000ms'");
  const result=await client.query(ENTITLEMENT_SQL,[user.id]);
  if((await client.query('ROLLBACK')).command!=='ROLLBACK')throw Error('rollback_not_confirmed');
  begun=false;discard=false;
  return interpretEntitlement(result.rows?.[0],now);
 }finally{
  if(begun&&client)try{await client.query('ROLLBACK')}catch{}
  try{if(client)client.release(discard)}finally{await pool.end()}
 }
}
