const run=document.querySelector('#run');
const status=document.querySelector('#status');
const result=document.querySelector('#result');
const player=document.querySelector('#player');
const expiry=document.querySelector('#expiry');
let expiryTimer;
run.addEventListener('click',async()=>{
  clearTimeout(expiryTimer); player.replaceChildren(); result.hidden=true; run.disabled=true;
  status.textContent='Checking protected stream…';
  try{
    const response=await fetch('/.netlify/functions/stream-smoke',{method:'POST',cache:'no-store',credentials:'same-origin'});
    const data=await response.json();
    if(!response.ok||!data.ok)throw new Error(typeof data.error==='string'?data.error:'test_failed');
    const url=new URL(data.iframeUrl);
    if(url.protocol!=='https:'||!/^customer-[a-z0-9]+\.cloudflarestream\.com$/i.test(url.host)||!Number.isFinite(data.expiresAt)||data.expiresAt<=Date.now())throw new Error('invalid_playback');
    const frame=document.createElement('iframe');frame.title='TRUCK Listening sample';frame.src=url.href;frame.allow='autoplay; encrypted-media; picture-in-picture; fullscreen';frame.allowFullscreen=true;frame.referrerPolicy='no-referrer';player.replaceChildren(frame);
    document.querySelector('#unsigned').textContent=`Unsigned: rejected (${data.unsignedStatus})`;
    document.querySelector('#signed').textContent=`Signed manifest: accessible (${data.signedStatus})`;
    expiry.textContent='Playback URL expires: '+new Date(data.expiresAt).toLocaleTimeString();
    result.hidden=false; status.textContent='Signed manifest verified. Press Play in the player to test actual video playback.';
    expiryTimer=setTimeout(()=>{player.replaceChildren();expiry.textContent='Test playback URL expired. Run the test again.';},Math.max(0,data.expiresAt-Date.now()));
  }catch(err){status.textContent='Test not completed: '+err.message;}finally{run.disabled=false;}
});
