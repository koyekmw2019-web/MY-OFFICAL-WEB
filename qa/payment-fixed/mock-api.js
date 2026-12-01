/* Temporary private QA fixture; never ship in the release. */
(()=>{
 const prices={week:30000,month:60000,"3months":90000,year:150000};
 const jpy={week:1000,month:2000,"3months":3000,year:5000};
 const user={id:"payment-fixed-qa-only",email:"qa@example.invalid",roles:[]};
 const dest={bank:"CB Pay",key:"cb-pay-mmk",currency:"MMK",type:"Digital Account",holder:"QA TEST ONLY — DO NOT TRANSFER",phone:"09000000000",number:"0000-0000-0000-0000"};
 const native=window.fetch.bind(window);
 window.YKIdentity={getUser:async()=>user,handleCallback:async()=>null};
 window.fetch=async(input,options={})=>{
   const url=new URL(input instanceof Request?input.url:input,location.href);
   if(url.origin!==location.origin)throw Error("QA external network disabled");
   if(!url.pathname.startsWith('/.netlify/functions/'))return native(input,options);
   const name=url.pathname.split('/').pop();
   if(name==='exam-status')return Response.json({authenticated:true,email:user.email,roles:[],student:null,paid:null,pendingPayment:null,freeUsedTypes:['truck']});
   if(name==='exam-bank-details')return Response.json({banks:[{bank:"QA JAPAN ONLY — DO NOT TRANSFER",holder:"QA TEST ONLY",type:"Ordinary",number:"0000000"}],mmkAvailable:true,mmkPrices:prices});
   if(name==='exam-payment-quote'){
     const plan=JSON.parse(options.body).plan;
     if(!Object.hasOwn(prices,plan))return Response.json({error:'Invalid QA plan'},{status:400});
     const now=Date.now();
     return Response.json({quote:{id:"qa-test-only",plan,currency:"MMK",amountYen:jpy[plan],amountMMK:prices[plan],source:"YKOC Fixed",priceVersion:"2026-12-01-fixed-v1",issuedAt:now,expiresAt:now+1800000},destination:dest,token:"QA-ONLY-NOT-A-VALID-QUOTE"});
   }
   if(name==='exam-payment-submit')return Response.json({ok:true,paymentId:1,status:"pending",qa:true});
   return Response.json({error:"QA only: API not simulated"},{status:403});
 };
 window.addEventListener('DOMContentLoaded',()=>{
   const bar=document.createElement('div');
   bar.setAttribute('role','status');
   bar.style.cssText='position:fixed;z-index:99999;top:0;left:0;right:0;background:#9b1233;color:white;font:bold 13px system-ui;padding:6px 10px;display:flex;align-items:center;justify-content:space-between;gap:8px';
   bar.innerHTML='<span>QA TEST ONLY — NO REAL TRANSFERS</span><button type="button" id="qaOpenPlans" style="background:white;color:black;padding:8px;border-radius:8px">Open QA Plans</button>';
   document.body.append(bar);
   bar.querySelector('button').onclick=()=>window.YKExamAccess?.planModal();
 });
})();
