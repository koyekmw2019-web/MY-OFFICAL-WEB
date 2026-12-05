// Adapter to the existing YKOC tables. Read-only, no student/payment mutation.
// SQL mirrors exam-status and exam-access, including active class dates.
export function normalizeEndpoint(url){
 try{const u=new URL(url);if(!['postgres:','postgresql:'].includes(u.protocol))return null;return u.hostname.toLowerCase().replace('-pooler.','.')+'/'+u.pathname.slice(1)}catch{return null}
}
export function assertIsolatedDatabase(actualUrl,expectedQaEndpoint,productionEndpoint){
 const actual=normalizeEndpoint(actualUrl);
 if(!actual||!expectedQaEndpoint||!productionEndpoint||expectedQaEndpoint===productionEndpoint||actual!==expectedQaEndpoint||actual===productionEndpoint)throw Error('qa_database_not_confirmed');
}
export async function studentEntitlement(db,user,now=Date.now()){
 if(!user?.id)return {authenticated:false};
 const [result]=await db.sql`
  SELECT
   (SELECT MAX(EXTRACT(EPOCH FROM ((expire_date+1)::timestamp AT TIME ZONE current_setting('TimeZone')))*1000)
    FROM exam_students WHERE linked_user_id=${user.id} AND status='active'
      AND CURRENT_DATE BETWEEN class_start AND expire_date) AS student_until,
   (SELECT MAX(EXTRACT(EPOCH FROM expires_at)*1000)
    FROM exam_paid_access WHERE user_id=${user.id} AND starts_at<=NOW() AND expires_at>NOW()) AS paid_until,
   (EXISTS(SELECT 1 FROM exam_students WHERE linked_user_id=${user.id} AND expire_date<CURRENT_DATE)
     OR EXISTS(SELECT 1 FROM exam_paid_access WHERE user_id=${user.id} AND expires_at<=NOW())) AS expired
 `;
 if(!result)throw Error('entitlement_unavailable');
 const ends=[result.student_until,result.paid_until].filter(v=>v!==null&&v!==undefined).map(Number);
 if(ends.some(v=>!Number.isFinite(v)))throw Error('entitlement_unavailable');
 const until=ends.length?Math.max(...ends):null;
 return {authenticated:true,until,expired:result.expired===true||until!==null&&until<=now};
}
