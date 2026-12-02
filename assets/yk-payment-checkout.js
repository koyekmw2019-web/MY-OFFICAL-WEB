window.YKPaymentCheckout=async function checkoutPayment(k,{requireAuth,PLANS,v737Lang,overlay,api,esc,$,showAuthError,save,LS_PENDING,syncStatus,v737Localize}){
  if(!document.getElementById("yk-dual-payment-css")){const link=document.createElement("link");link.id="yk-dual-payment-css";link.rel="stylesheet";link.href="/assets/yk-payment-checkout.css?v=mmkfixed1";document.head.appendChild(link)}
  const user=await requireAuth('Please login before purchasing an exam plan.');if(!user)return;
  const p=PLANS[k];if(!p)return;
  const lang=v737Lang(),tr=(en,my,ja)=>lang==='my'?my:lang==='ja'?ja:en;
  const planLabel=({week:tr('1 Week','၁ ပတ်','1週間'),month:tr('1 Month','၁ လ','1か月'),'3months':tr('3 Months','၃ လ','3か月'),year:tr('1 Year','၁ နှစ်','1年')})[k]||p.name;
  const o=overlay(`<div class="exam-v728-modal-head"><h3>Checkout · ${p.name}</h3><button class="exam-v728-close">✕</button></div><div class="exam-pending-v728"><div class="big">⏳</div><p>Loading secure bank details…</p></div>`);
  const modal=o.querySelector('.exam-v728-modal');
  try{
    const {res,data}=await api('exam-bank-details');
    if(!res.ok)throw new Error(data?.error||'Could not load bank details');
    const banks=Array.isArray(data?.banks)?data.banks:[];
    if(!banks.length&&!data?.mmkAvailable)throw new Error('Bank details are not configured yet.');
    const opts=banks.map((b,i)=>`<option value="${esc(b.bank||b.name||b.key||'')}">${esc(b.bank||b.name||b.key||`Bank ${i+1}`)}</option>`).join('');
    modal.innerHTML=`<div class="exam-v728-modal-head"><h3>Checkout · ${p.name}</h3><button class="exam-v728-close">✕</button></div><div class="exam-checkout-v728"><div class="exam-checkout-box"><h4>Selected Plan</h4><p><b id="paySelectedAmount">${p.name} — ¥${p.price.toLocaleString()}</b><br>Access starts when Admin approves your receipt.</p></div>
    <div class="exam-checkout-box yk-payment-methods"><h4>${tr('Payment method','ငွေပေးချေမည့်နည်းလမ်း','お支払い方法')}</h4><div class="yk-pay-choices" role="group" aria-label="Payment method">${banks.length?'<button type="button" id="payJPY" aria-pressed="true">🇯🇵 Japan Bank <small>JPY</small></button>':''}${data.mmkAvailable?'<button type="button" id="payMMK" aria-pressed="false"><img src="/assets/cb-pay-logo.jpg" alt="" width="32" height="32"> CB Pay <small>MMK</small></button>':''}</div>
    <div id="payJPDetails"><select id="payBank" class="bank-select-v735" aria-label="Bank">${opts}</select><div id="payBankDetails" class="exam-bank-placeholder bank-details-v735"></div></div>
    <div id="payMMKDetails" hidden aria-live="polite"></div><ol class="payment-steps-v737"><li>Transfer the exact plan amount to the selected bank account.</li><li>Save the transfer receipt or screenshot.</li><li>Upload the receipt below and submit the request.</li><li>Wait for Admin approval. Paid access starts at the approval time.</li></ol></div>
    <div class="exam-form-v728"><label for="payName">Transfer Name / Payer Name</label><input id="payName" placeholder="Name used for the bank transfer"><div class="payment-hint-v737">Use the same name as your bank transfer so Admin can match the payment.</div><label>Login Email</label><input value="${esc(user.email||'')}" disabled><label for="payDate">Transfer date</label><input id="payDate" type="date"><label for="payReceipt">Receipt image / PDF (max ~4.5 MB)</label><input id="payReceipt" type="file" accept="image/*,.pdf"><div id="payMsg" class="auth-message-v735" style="display:none" role="status"></div><button class="primary" id="paySubmit">Submit Receipt</button></div></div>`;
    $('.exam-v728-close',o).onclick=()=>o.classList.remove('open');
    const sel=$('#payBank',o),details=$('#payBankDetails',o),cb=$('#payMMKDetails',o),submit=$('#paySubmit',o);
    let mode='JPY',issued=null,sequence=0,submitting=false;
    const quoteStorage='yk-payment-quote-v1:'+user.id+':'+k;
    const saveQuote=x=>{try{if(x)sessionStorage.setItem(quoteStorage,JSON.stringify(x));else sessionStorage.removeItem(quoteStorage)}catch{}};
    const previousQuote=()=>{try{const x=JSON.parse(sessionStorage.getItem(quoteStorage)||'null');return x?.quote?.plan===k&&x.quote.expiresAt+86400000>Date.now()?x:null}catch{return null}};
    const renderBank=()=>{const b=banks[sel.selectedIndex]||banks[0];if(b)details.innerHTML=`Bank: ${esc(b.bank||b.name||'')}<br>${b.branch?`Branch: ${esc(b.branch)}<br>`:''}Account: ${esc(b.type||'')} ${esc(b.number||'')}<br>Holder: ${esc(b.holder||'')}`};
    const setSubmit=()=>{submit.disabled=submitting||(mode==='MMK'&&(!issued||Date.now()>issued.quote.expiresAt+86400000))||(mode==='JPY'&&!banks.length)};
    const copy=async(value,btn)=>{try{await navigator.clipboard.writeText(String(value));btn.textContent=tr('Copied','ကူးယူပြီး','コピー済み')}catch{btn.textContent=tr('Copy manually','ကိုယ်တိုင်ကူးယူပါ','手動でコピー')}};
    const bindCopy=(id,value)=>{$('#'+id,o).onclick=e=>copy(value,e.currentTarget)};
    const time=v=>new Intl.DateTimeFormat('en-GB',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Yangon'}).format(new Date(v))+' MMT';
    const renderQuote=()=>{
      const {quote:q,destination:d}=issued;
      const expired=Date.now()>q.expiresAt;
      $('#paySelectedAmount',o).textContent=planLabel+' — '+Number(q.amountMMK).toLocaleString('en-US')+' MMK';
      cb.innerHTML=`<div class="yk-pay-rate"><small>${q.source==='YKOC Fixed'?tr('Fixed plan price','Plan အလိုက် သတ်မှတ်ဈေးနှုန်း','プラン固定価格'):tr('Locked payment amount','သတ်မှတ်ထားသည့် ငွေပမာဏ','確定振込金額')}</small><div class="yk-pay-amount"><span>${tr('Exact amount to transfer','လွှဲရမည့် ငွေပမာဏ','振込金額')}</span><strong>${Number(q.amountMMK).toLocaleString('en-US')} MMK</strong><button type="button" id="copyPayAmount">${tr('Copy amount','ငွေပမာဏ ကူးယူရန်','金額コピー')}</button></div><small>${tr('Payment details valid until','ငွေလွှဲအချက်အလက် သက်တမ်း','振込情報の有効期限')}: ${esc(time(q.expiresAt))}</small></div>
      <div class="yk-pay-account"><b>CB Pay · Digital Account</b><span>${tr('Account holder','အကောင့်ပိုင်ရှင်','口座名義')}</span><strong>${esc(d.holder)}</strong><span>CB Pay Phone</span><div><b>${esc(d.phone)}</b><button type="button" id="copyPayPhone">Copy</button></div><span>Digital Account Number</span><div><b>${esc(d.number)}</b><button type="button" id="copyPayAccount">Copy</button></div></div>
      <p class="payment-hint-v737">${expired?tr('Payment details expired. If you already paid before expiry, upload the original receipt for Admin review. Do not transfer again.','ငွေလွှဲအချက်အလက် သက်တမ်းကုန်ပါပြီ။ သက်တမ်းအတွင်း လွှဲပြီးပါက မူရင်းပြေစာတင်ပါ။ ထပ်မလွှဲပါနှင့်။','有効期限切れ。期限内に振込済みの場合は領収書を提出してください。再振込しないでください。'):tr('Transfer directly to CB Pay.','CB Pay သို့ တိုက်ရိုက်လွှဲပါ။','CB Payへ直接お振り込みください。')}</p>
      <button type="button" id="payRefreshQuote">${tr('Refresh payment details (not yet paid)','မလွှဲရသေးပါက ငွေလွှဲအချက်အလက် အသစ်ယူရန်','未振込の場合のみ振込情報を更新')}</button>`;
      bindCopy('copyPayAmount',q.amountMMK);bindCopy('copyPayPhone',d.phone);bindCopy('copyPayAccount',d.number);
      if(expired){['copyPayAmount','copyPayPhone','copyPayAccount'].forEach(id=>{$('#'+id,o).disabled=true})}
      $('#payRefreshQuote',o).onclick=()=>{if(!confirm(tr('Only refresh if you have NOT transferred. Continue?','ငွေ မလွှဲရသေးမှသာ အချက်အလက် အသစ်ယူပါ။ ဆက်လုပ်မလား။','未振込の場合のみ更新してください。続行しますか？')))return;issued=null;saveQuote(null);loadQuote()};
      setSubmit();
    };
    async function loadQuote(){
      const run=++sequence;$('#paySelectedAmount',o).textContent=planLabel;setSubmit();cb.innerHTML='<p>⏳ Loading payment details…</p>';
      try{
        const {res,data}=await api('exam-payment-quote',{method:'POST',body:JSON.stringify({plan:k})});
        if(run!==sequence||mode!=='MMK'||!o.classList.contains('open'))return;
        if(!res.ok||!data?.quote||!data?.token||!data?.destination)throw new Error(data?.error||'Payment details unavailable');
        issued=data;saveQuote(issued);renderQuote();
      }catch(e){if(run!==sequence||mode!=='MMK')return;issued=null;cb.innerHTML=`<p class="auth-error-v735">${tr('CB Pay payment details are unavailable. Do not transfer yet.','CB Pay ငွေလွှဲအချက်အလက် မရနိုင်သေးပါ။ ငွေမလွှဲပါနှင့်။','CB Payの振込情報を取得できません。振込しないでください。')}</p><button id="payRetryQuote" type="button">Retry</button>`;$('#payRetryQuote',o).onclick=loadQuote;setSubmit()}
    }
    function choose(next){
      if(submitting)return;
      mode=next;sequence++;
      $('#payJPY',o)?.setAttribute('aria-pressed',String(mode==='JPY'));
      $('#payMMK',o)?.setAttribute('aria-pressed',String(mode==='MMK'));
      $('#payJPDetails',o).hidden=mode!=='JPY';cb.hidden=mode!=='MMK';
      if(mode==='MMK'){issued=issued||previousQuote();if(issued)renderQuote();else {$('#paySelectedAmount',o).textContent=planLabel;loadQuote()}}else $('#paySelectedAmount',o).textContent=planLabel+' — ¥'+p.price.toLocaleString()
      setSubmit();
    }
    renderBank();sel.onchange=renderBank;
    if($('#payJPY',o))$('#payJPY',o).onclick=()=>choose('JPY');
    if($('#payMMK',o))$('#payMMK',o).onclick=()=>choose('MMK');
    choose(banks.length?'JPY':'MMK');
    const tick=setInterval(()=>{if(!o.classList.contains('open')||!o.contains(submit)){clearInterval(tick);return}if(mode==='MMK'&&issued){if(Date.now()>issued.quote.expiresAt&&!$('#copyPayAmount',o)?.disabled)renderQuote();setSubmit()}},1000);
    submit.onclick=async()=>{
      const m=$('#payMsg',o),file=$('#payReceipt',o).files?.[0],date=$('#payDate',o).value;
      m.style.display='block';m.classList.remove('auth-error-v735');
      if(!$('#payName',o).value.trim()||!file){showAuthError(m,'Name and receipt file are required.');return}
      if(mode==='MMK'&&(!issued||!date)){showAuthError(m,tr('A valid quote and transfer date are required.','ငွေလွှဲအချက်အလက်နှင့် ငွေလွှဲရက် လိုအပ်ပါတယ်။','有効な見積もりと振込日が必要です。'));return}
      const fd=new FormData();fd.append('plan',k);fd.append('name',$('#payName',o).value.trim());fd.append('bank',mode==='MMK'?'cb-pay-mmk':sel.value);fd.append('transferDate',date);fd.append('receipt',file);if(mode==='MMK')fd.append('quoteToken',issued.token);
      submitting=true;setSubmit();m.textContent='Uploading receipt…';
      try{
        const {res,data}=await api('exam-payment-submit',{method:'POST',body:fd});
        if(!res.ok)throw new Error(data?.error||'Payment submission failed');
        if(mode==='MMK')saveQuote(null);
        save(LS_PENDING,{paymentId:data.paymentId,plan:k,at:Date.now()});
        modal.innerHTML=`<div class="exam-v728-modal-head"><h3>Payment Pending</h3><button class="exam-v728-close">✕</button></div><div class="exam-pending-v728"><div class="big">✅</div><h3>Receipt submitted</h3><p>Your request #${esc(data.paymentId)} is waiting for Admin approval. Paid access starts at the approval time.</p><div class="payment-status-v737"><b>Payment Status</b><span>1. Receipt received</span><span>2. Waiting for Admin review</span><span>3. Access starts after approval</span></div><span class="pending-pill-v735">PENDING</span></div>`;
        $('.exam-v728-close',o).onclick=()=>o.classList.remove('open');await syncStatus();
      }catch(e){showAuthError(m,e.message)}finally{submitting=false;setSubmit()}
    };
    v737Localize(o);
  }catch(e){modal.innerHTML=`<div class="exam-v728-modal-head"><h3>Checkout unavailable</h3><button class="exam-v728-close">✕</button></div><div class="auth-message-v735 auth-error-v735">${esc(e.message)}</div>`;$('.exam-v728-close',o).onclick=()=>o.classList.remove('open')}
};
