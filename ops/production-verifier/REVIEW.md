# YKOC private Production verifier

**Review ဆုံးဖြတ်ချက်** — synthetic QA အောင်သည်။ Production စစ်ဆေးမှုနှင့် ယာယီ deployment အတွက် owner approval လိုသည်။

| Review အခြေခံ | အတည်ပြုထားသောတန်ဖိုး |
| --- | --- |
| QA parent | `2bfa576a4cdad4f19096d2ba0c322ed61d204db2` |
| Canonical Netlify project | `yekun-mryethemenstyle` · `357cec84-2ad8-49b4-924b-2f5cb4325c15` |
| Rollback target | Locked deploy `6b1ac1a8c00227068251e70d` · source `a3eae6dd2c1bf110340e70a9af8f8940b2758dd2` |

## Security review

| စစ်ဆေးချက် | ထိန်းချုပ်မှု |
| --- | --- |
| Public access | Adapter ကို functions directory နှင့် public output အပြင်ဘက်တွင် ထားသည်။ နောင်တွင် stage လုပ်ပါက Netlify Scheduled Function အဖြစ်သာ ပါဝင်မည်။ ဒီ function အမျိုးအစားကို public URL မှ ခေါ်၍မရပါ။ HTTP body၊ headers နှင့် cookies ကို handler က အသုံးမပြုပါ။ |
| Admin authentication | Server က owner သတ်မှတ်ထားသော admin ၏ Ed25519 public key ဖြင့် signed command ကို စစ်သည်။ Netlify dashboard မှ **Run now** သည် ထို command ကို process လုပ်ပေးသည်။ Button နှိပ်သူ၏ identity ကို scheduled invocation က သက်သေမပြပါ။ ခွင့်ပြုသူကို pinned signing key ဖြင့် အတည်ပြုသည်။ Private signing key ကို owner-controlled vault/operator တွင်သာ ထားရမည်။ |
| Production binding | Platform ၏ site ID၊ Production context၊ published status နှင့် deploy ID ကို စစ်သည်။ Signed command တွင်လည်း ထို site၊ context၊ deploy နှင့် သတ်မှတ်ထားသော စစ်ဆေးမှုကို ချည်ထားသည်။ Operator helper က လက်ရှိ published deploy ကို Netlify site record နှင့် deploy record နှစ်ခုလုံးဖြင့် တိုက်စစ်သည်။ |
| Default / expiry | `YKOC_VERIFIER_ENABLED` ပျောက်နေခြင်း သို့မဟုတ် `true` အတိအကျမဟုတ်ခြင်း၊ public key ပျောက်နေခြင်း၊ သက်တမ်းလွန်ခြင်းတို့တွင် ရပ်သည်။ Signed command သက်တမ်း အများဆုံး ၁၂၀ စက္ကန့်၊ အနာဂတ်မှ စ၍အသုံးပြုနိုင်သော command ကိုလည်း ရပ်သည်။ Annual cron သတ်မှတ်ထားသော January 1 UTC တစ်ရက်လုံး လုပ်ဆောင်မှု ပိတ်သည်။ |
| Replay / rate | Netlify Blobs တွင် `onlyIfNew` conditional writes ဖြင့် **deploy တစ်ခုလျှင် တစ်ခါ** နှင့် **site တစ်ခုလျှင် UTC နာရီတစ်ကွက်အတွင်း တစ်ခါ** ကန့်သတ်သည်။ Credential ဖတ်ခြင်းမတိုင်မီ claim နှစ်ခုလုံး အောင်ရသည်။ အခြား instance ကို ပြန်ခေါ်လည်း ကန့်သတ်ချက် သက်ရောက်သည်။ Storage မသေချာခြင်း၊ အချိန်ကုန်ခြင်းရှိလျှင် ရပ်သည်။ |
| State / privacy | Deploy-specific store တွင် signed approval နှင့် `used` marker၊ site store တွင် hour marker သာ ရေးသည်။ Approval တွင် လက်ခံအကောင့်၏ salted SHA-256 commitment ပါသည်။ Raw account၊ HMAC သို့မဟုတ် Google token ကို မသိမ်းပါ။ Database client၊ SQL၊ email dispatcher နှင့် payment submit handler တို့သည် bundle ထဲ မပါဝင်ပါ။ |
| Diagnostics | Function response သည် body မပါသော 204 ဖြစ်သည်။ Private log မှာ သတ်မှတ်ထားသော event နှင့် သက်ဆိုင်ရာ `PASS`၊ `FAIL`၊ `NOT_VERIFIED` များသာ ပါသည်။ Provider error၊ exception၊ request body၊ bearer token၊ quote သို့မဟုတ် လက်ခံအကောင့် တန်ဖိုးများကို မရေးပါ။ |

Gmail အတွက် Google token endpoint ကို refresh request တစ်ကြိမ် ပို့သည်။ Scope လျှော့တောင်းခြင်း မပြုပါ။ ရရှိသော access token ဖြင့် Google tokeninfo ကို POST လုပ်ပြီး `gmail.send` တစ်ခုတည်းနှင့် OAuth client audience ကို စစ်သည်။ Refresh response တွင် scope ပျောက်နေပါက tokeninfo မှ သက်သေ လိုအပ်သည်။ Token ကို URL တွင် မထည့်ပါ။ Redirect မလိုက်ပါ။ Gmail send endpoint သုံးထားခြင်း မရှိပါ။

CB Pay အတွက် owner က သီးခြားအတည်ပြုထားသော ဘဏ်မှတ်တမ်းမှ holder၊ phone၊ number ကို local operator helper က canonical ပုံစံပြောင်းပြီး signed approval ထဲ၌ commitment အဖြစ် ထည့်သည်။ Production config မှ တွက်ထားသော commitment နှင့် constant-time နည်းဖြင့် တိုက်စစ်သည်။ HMAC စစ်ရာတွင် app ၏ `signQuote` နှင့် `verifyQuote` ကို အတူသုံးသည်။ Synthetic subject၊ အတု destination နှင့် ၂၀၀၀ ခုနှစ် timestamp ကို သုံး၍ မှန်ကန်သော signature လက်ခံကြောင်းနှင့် ၁ bit ပြောင်းထားသော signature ငြင်းကြောင်း စစ်သည်။ စစ်ဆေးချက်သည် လက်ခံဘဏ်တွင် အမှန်တကယ် ငွေဝင်နိုင်မှုကို သက်သေမပြပါ။

**Trust boundary** — Netlify operator၊ admin public-key pin နှင့် Blobs write/delete လုပ်နိုင်သူများကို ယုံကြည်ရသည်။ Production site အောက်က untrusted branch သို့မဟုတ် build က approval/markers ကို ပြင်နိုင်လျှင် မစပါနှင့်။ Dashboard invocation နှင့် private logs များကို ခွင့်ရှိသူများသာ အသုံးပြုနိုင်ကြောင်း၊ HTTP headers၊ body သို့မဟုတ် signed URLs ကို ထုတ်မယ့် debug tracing/log drains မရှိကြောင်း အရင်စစ်ရမည်။ Live platform access control နှင့် credential validity ကို local test က အတည်မပြုနိုင်ပါ။

## Controlled deployment အစီအစဉ်

1. Owner က ဤ review နှင့် exact diff ကို အတည်ပြုပြီး maintenance window တစ်ခု သတ်မှတ်ပါ။ Target site၊ လက်ရှိ published deploy၊ lock၊ rollback ခွင့်နှင့် customer flags သုံးခု OFF ကို တိုက်စစ်ပါ။ အပေါ်က baseline ပြောင်းထားပါက အဲဒီနေရာမှာ ရပ်ပါ။ Existing plan တွင် Scheduled Functions၊ Blobs နှင့် site permissions ရှိရမည်။
2. Locked production source မှ isolated artifact ပြင်ပါ။ Reviewed branch မှ `approval.mts`၊ `checks.mts`၊ `runtime.mts` ကို `ops/production-verifier/` သို့ overlay လုပ်ပါ။ `ykoc-credential-check.mts` တစ်ဖိုင်ကိုသာ `netlify/functions/` သို့ stage လုပ်ပါ။ Operator helper/test မပါရ။ Existing package versions၊ shared payment helpers၊ public file hashes၊ handlers နှင့် redirects ကို locked release နှင့် တိုက်စစ်ပါ။ ခြားနားချက်သည် private scheduled function တစ်ခုသာ ဖြစ်ရမည်။ QA release branch တစ်ခုလုံးကို မတင်ရ။
3. Owner-controlled vault မှ admin public key fingerprint ကို သီးခြားလမ်းကြောင်းဖြင့် တိုက်စစ်ပါ။ Private key ကို operator တွင်သာ ထားပါ။ သတ်မှတ်ထားသော site ၏ Production / Functions scope တွင် `YKOC_VERIFIER_ADMIN_SPKI` (Base64 DER SPKI) နှင့် ယာယီ `YKOC_VERIFIER_ENABLED=true` ကို ပြင်ဆင်ပါ။ Customer flags အားလုံး OFF ထားပါ။ Finance owner က independently အတည်ပြုသည့် CB destination ကို vault reference ဖြင့်သာ ရယူပါ။ `EXAM_CB_PAY_JSON` ကို expected value အဖြစ် ပြန်မသုံးရ။
4. Approved window အတွင်း reviewed artifact ကိုသာ publish လုပ်ပြီး ပြန် lock လုပ်ပါ။ Main merge မလိုပါ။ New deploy ID၊ site/context၊ private scheduled type၊ dashboard roles နှင့် public URL မှ function မခေါ်နိုင်ကြောင်း permit မထုတ်မီ စစ်ပါ။ Public route၊ unexpected file diff၊ access ပြဿနာ သို့မဟုတ် အပိုကုန်ကျစရိတ် တွေ့လျှင် ရပ်ပြီး rollback လုပ်ပါ။
5. သီးခြား private operator process တွင် `authorize.mts <exact-new-deploy-id>` ကို run ပါ။ Site-authorized Netlify session ကို process ထဲသို့ လုံခြုံစွာ bind လုပ်ပါ။ FD 3 မှ admin key၊ FD 4 မှ independent CB record ကို vault pipes ဖြင့် ပေးပါ။ User၊ shell history၊ command arguments သို့မဟုတ် CI logs ထဲ secrets မထည့်ပါနှင့်။ Helper က approval ကို private deploy store သို့ တိုက်ရိုက်တစ်ကြိမ်ရေးသည်။ Operator က ၁၂၀ စက္ကန့်အတွင်း Netlify dashboard ၏ **Run now** ကို တစ်ကြိမ် အသုံးပြုပါ။
6. Private log တွင် `YKOC_VERIFIER_RESULT` နှင့် status လေးခုကိုသာ မှတ်တမ်းယူပါ။ 204 တစ်ခုတည်းဖြင့် PASS မသတ်မှတ်ပါနှင့်။ Marker ရေးပြီး စစ်ချက်မပြီးခြင်း၊ expiry သို့မဟုတ် provider error ဖြစ်လျှင် အလိုအလျောက် ထပ်မလုပ်ပါနှင့်။ နောက်ထပ် run အတွက် သီးခြား review/window လိုသည်။

## Cleanup နှင့် rollback

အောင်မြင်မှု၊ timeout၊ မှားယွင်းမှု အားလုံးအတွက် rollback target `6b1ac1a8c00227068251e70d` ကို ပြန် publish လုပ်ပြီး lock ပြန်စစ်ပါ။ Previous deploy ကိုရွေးခြင်းက function ကို current published site မှ ချက်ချင်း ဖယ်ရှားသည်။ Config ပြောင်းလဲမှုတစ်ခုတည်းကို runtime kill switch အဖြစ် အားမကိုးပါနှင့်။

Temporary verifier variables နှစ်ခုကို ဖယ်ရှားပါ။ Original customer flags သုံးခု OFF၊ original functions/public files နှင့် လက်ရှိ lock ကို အတည်ပြုပါ။ Reviewed deployment ၏ signed approval ကို ဖျက်ပါ။ ခွင့်ပြုသက်တမ်းကုန်ပြီး verifier ပါသော deploy သည် published မဖြစ်တော့မှ `used` marker ကို ဖျက်ပါ။ Hour marker ကို သက်ဆိုင်ရာ UTC နာရီကုန်ပြီးမှ ဖယ်ရှားပါ။ ဒီစစ်ဆေးမှုနှင့် သက်ဆိုင်သော keys များကိုသာ ဖယ်ရှားပါ။ Operator ဝင်ရောက်ခွင့်ယာယီ ထုတ်ထားပါက ရုပ်သိမ်းပါ။ သီးခြား administrative signing key ကို ယာယီသုံးထားပါက owner vault policy အတိုင်း retire လုပ်ပါ။

## Execution evidence

- Node 24.24.0၊ pinned `@netlify/blobs` 11.1.7 နှင့် `@netlify/functions` 6.0.3 သုံး၍ isolated synthetic tests **10/10 PASS**, skip 0။ Google responses အားလုံး synthetic ဖြစ်ပြီး actual SDK adapter ကို authenticated loopback Blobs server ဖြင့် စစ်ခဲ့သည်။
- Concurrent invocations ၃၂ ခုကို shared atomic test store ဖြင့် စစ်ရာတွင် refresh တစ်ကြိမ်နှင့် tokeninfo တစ်ကြိမ်သာ ဝင်သည်။ Separate cold-start replay၊ different deploy within the same hour နှင့် storage error များကိုလည်း စစ်ခဲ့သည်။
- Locked source ဖြင့် offline staging ပြုလုပ်၍ Node 22 target အတွက် private function တစ်ခုတည်းကို bundle လုပ်နိုင်ကြောင်း စစ်ထားသည်။ App build၊ deployment သို့မဟုတ် migration မပါဝင်ပါ။
- QA evidence ကို ပြန်ထုတ်ရန် `node --test tests/private-runtime-verifier.test.mjs` ဖြစ်သည်။ Exact file changes ကို QA parent နှင့် review commit ကြား Git diff ဖြင့်ကြည့်နိုင်သည်။

[Netlify Scheduled Functions](https://docs.netlify.com/build/functions/scheduled-functions/) · [Functions context](https://docs.netlify.com/build/functions/api/#deploy) · [Blobs conditional writes](https://docs.netlify.com/build/data-and-storage/netlify-blobs/) · [Google OAuth server flow](https://developers.google.com/identity/protocols/oauth2/web-server)
