import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {assertDisposableBuild} from '../integration/guard-ci-build.mjs';
import {ENTITLEMENT_SQL,interpretEntitlement} from '../../../netlify/functions/_shared/listening-real-db.mjs';
import {accessFor} from '../../../netlify/functions/_shared/listening-access.mjs';
assertDisposableBuild();
assert.equal(process.env.GITHUB_ACTIONS,'true');
const sql=(statement)=>execFileSync('psql',['-X','-q','-t','-A','-h','127.0.0.1','-p','5432','-U','ykoc_ci','-d','ykoc_ci','-v','ON_ERROR_STOP=1','-c',statement],{encoding:'utf8',env:{PATH:process.env.PATH,PGPASSWORD:'ykoc_ci_test_only',PGSSLMODE:'disable'}}).trim();
assert.equal(sql("SELECT current_database() || ':' || current_user"),'ykoc_ci:ykoc_ci');
const hash='a'.repeat(64);
sql(`BEGIN;
INSERT INTO public.exam_students(student_code,name,class_name,class_start,expire_date,verification_code_hash,linked_user_id,status) VALUES
('CI-LISTEN-1','CI fixture','TRUCK',CURRENT_DATE-1,CURRENT_DATE+1,'${hash}','listen-ci-student','active'),
('CI-LISTEN-2','CI fixture','TRUCK',CURRENT_DATE-10,CURRENT_DATE-1,'${hash}','listen-ci-expired','active'),
('CI-LISTEN-3','CI fixture','TRUCK',CURRENT_DATE+1,CURRENT_DATE+10,'${hash}','listen-ci-future','active');
WITH payment AS (INSERT INTO public.exam_payment_requests(user_id,user_email,payer_name,plan_code,amount_yen,bank_key,transfer_date,receipt_blob_key,status) VALUES
('listen-ci-paid','synthetic@example.invalid','CI fixture','month',2000,'CI test bank',CURRENT_DATE,'ci-receipt','approved') RETURNING id,user_id)
INSERT INTO public.exam_paid_access(user_id,payment_request_id,starts_at,expires_at) SELECT user_id,id,NOW()-INTERVAL '1 day',NOW()+INTERVAL '1 day' FROM payment;
COMMIT;`);
const modes=[['free','free',2],['student','paid',35],['paid','paid',35],['expired','expired',2],['future','free',2]];
for(const [name,mode,count] of modes){
 const row=JSON.parse(sql(`BEGIN READ ONLY; PREPARE entitlement(text) AS SELECT row_to_json(q) FROM (${ENTITLEMENT_SQL}) q; EXECUTE entitlement('listen-ci-${name}'); ROLLBACK;`));
 const now=Date.now(),state=accessFor(interpretEntitlement(row,now),now);
 assert.equal(state.mode,mode,name);assert.equal(state.keys.length,count,name);
 console.log('Disposable PostgreSQL '+name+': '+state.keys.length+'/35');
}
assert.equal(accessFor({authenticated:false},Date.now()).keys.length,0);
