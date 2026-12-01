/** Disposable PostgreSQL-in-WASM integration test. No network or hosted DB.
 * Install @electric-sql/pglite in an isolated temporary directory and set
 * PGLITE_MODULE to the installed package's dist/index.js.
 */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
if (!process.env.PGLITE_MODULE) throw Error('Set PGLITE_MODULE to disposable PGlite installation');
const {PGlite}=await import(pathToFileURL(process.env.PGLITE_MODULE));
const db=new PGlite();
const read=p=>readFileSync(p,'utf8');
try{
 await db.exec(read('netlify/database/migrations/20261021131500_exam_backend.sql'));
 await db.exec(read('netlify/database/migrations/20261031090000_payment_soft_delete.sql'));
 const insertJP="INSERT INTO exam_payment_requests(user_id,user_email,payer_name,plan_code,amount_yen,bank_key,receipt_blob_key) VALUES('test-jp','test@example.invalid','TEST','month',2000,'Japan QA Bank','test-jp/receipt')";
 await db.exec(insertJP);
 const legacy=await db.query("SELECT amount_yen,to_jsonb(exam_payment_requests)->'payment_quote' AS payment_quote FROM exam_payment_requests");
 assert.deepEqual(legacy.rows,[{amount_yen:2000,payment_quote:null}]);
 await db.exec(read('release/payment-mmk/staged-migrations/20261201090000_payment_mmk_quotes.sql'));
 await db.exec(read('release/payment-mmk/staged-migrations/20261201090000_payment_mmk_quotes.sql'));
 const {rows:ready}=await db.query("SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=current_schema() AND table_name='exam_payment_requests' AND column_name='payment_quote' AND data_type='jsonb') AND to_regclass('exam_payment_quote_unique') IS NOT NULL AS ready");
 assert.equal(ready[0].ready,true);
 assert.deepEqual((await db.query("SELECT amount_yen,payment_quote FROM exam_payment_requests")).rows,[{amount_yen:2000,payment_quote:null}]);
 const bill={id:'qa-quote-1',currency:'MMK',amountMMK:57547,amountYen:2000,plan:'month',rate:'28.773400',userId:'test-mmk',destination:{number:'0000-0000-0000-0000'}};
 const sql="INSERT INTO exam_payment_requests(user_id,user_email,payer_name,plan_code,amount_yen,bank_key,transfer_date,receipt_blob_key,payment_quote) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb) ON CONFLICT ((payment_quote->>'id')) WHERE payment_quote IS NOT NULL DO NOTHING RETURNING id,submitted_at";
 const args=['test-mmk','test@example.invalid','TEST','month',2000,'cb-pay-mmk','2026-12-01','test-mmk/receipt',JSON.stringify(bill)];
 const mmk=await db.query(sql,args);assert.equal(mmk.rows.length,1);assert.equal((await db.query(sql,args)).rows.length,0);
 assert.equal((await db.query("SELECT count(*)::int AS n FROM exam_payment_requests")).rows[0].n,2);
 const admin=await db.query("SELECT to_jsonb(exam_payment_requests)->'payment_quote' AS payment_quote FROM exam_payment_requests WHERE bank_key='cb-pay-mmk'");assert.deepEqual(admin.rows[0].payment_quote,bill);
 const member=await db.query("SELECT (to_jsonb(exam_payment_requests)->'payment_quote') - 'userId' - 'destination' AS payment_quote FROM exam_payment_requests WHERE user_id='test-mmk'");
 assert.equal(member.rows[0].payment_quote.amountMMK,57547);assert.equal(member.rows[0].payment_quote.destination,undefined);assert.equal(member.rows[0].payment_quote.userId,undefined);
 await db.exec(insertJP);assert.equal((await db.query("SELECT count(*)::int AS n FROM exam_payment_requests WHERE payment_quote IS NULL")).rows[0].n,2);
 console.log('PASS disposable PostgreSQL: legacy pre-migration reads, idempotent staged schema, JPY preservation, locked MMK persistence, duplicate prevention, safe member projection');
}finally{await db.close()}
