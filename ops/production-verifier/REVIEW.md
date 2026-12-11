# YKOC Gmail Production credential verification

**Production Gmail refresh၊ scope နှင့် client identity ကို မစမ်းသပ်ရသေးပါ။** ဤ Gmail-only revision ကို Production တွင် တစ်ကြိမ်အသုံးပြုရန် owner ၏ exact commit approval လိုသည်။

| Review အခြေခံ | အတည်ပြုထားသောတန်ဖိုး |
| --- | --- |
| Review parent | `ff3e4526d263d50452624ca1937136a2a6e0780a` · Release QA `2bfa576a4cdad4f19096d2ba0c322ed61d204db2` |
| Canonical Netlify project | `yekun-mryethemenstyle` · `357cec84-2ad8-49b4-924b-2f5cb4325c15` |
| Rollback target | Locked deploy `6b1ac1a8c00227068251e70d` · source `a3eae6dd2c1bf110340e70a9af8f8940b2758dd2` |

## Security review

| စစ်ဆေးချက် | ထိန်းချုပ်မှု |
| --- | --- |
| Public access | Adapter ကို functions directory နှင့် public output အပြင်ဘက်တွင် ထားသည်။ နောင်တွင် stage လုပ်ပါက Netlify Scheduled Function အဖြစ်သာ ပါဝင်မည်။ ဒီ function အမျိုးအစားကို public URL မှ ခေါ်၍မရပါ။ HTTP body၊ headers နှင့် cookies ကို handler က အသုံးမပြုပါ။ |
| Admin authentication | Server က owner သတ်မှတ်ထားသော admin ၏ Ed25519 public key ဖြင့် signed command ကို စစ်သည်။ Netlify dashboard မှ **Run now** သည် ထို command ကို process လုပ်ပေးသည်။ Button နှိပ်သူ၏ identity ကို scheduled invocation က သက်သေမပြပါ။ ခွင့်ပြုသူကို pinned signing key ဖြင့် အတည်ပြုသည်။ Private signing key ကို owner-controlled private operator တွင်သာ ထားရမည်။ |
| Production binding | Platform ၏ site ID၊ Production context၊ published status နှင့် deploy ID ကို စစ်သည်။ Signed command တွင်လည်း ထို site၊ context၊ deploy နှင့် သတ်မှတ်ထားသော စစ်ဆေးမှုကို ချည်ထားသည်။ Operator helper က လက်ရှိ published deploy ကို Netlify site record နှင့် deploy record နှစ်ခုလုံးဖြင့် တိုက်စစ်သည်။ |
| Default / expiry | `YKOC_VERIFIER_ENABLED` ပျောက်နေခြင်း သို့မဟုတ် `true` အတိအကျမဟုတ်ခြင်း၊ public key ပျောက်နေခြင်း၊ သက်တမ်းလွန်ခြင်းတို့တွင် ရပ်သည်။ Signed command သက်တမ်း အများဆုံး ၁၂၀ စက္ကန့်၊ အနာဂတ်မှ စ၍အသုံးပြုနိုင်သော command ကိုလည်း ရပ်သည်။ Annual cron သတ်မှတ်ထားသော January 1 UTC တစ်ရက်လုံး လုပ်ဆောင်မှု ပိတ်သည်။ |
| Replay / rate | Netlify Blobs တွင် `onlyIfNew` conditional writes ဖြင့် **deploy တစ်ခုလျှင် တစ်ခါ** နှင့် **site တစ်ခုလျှင် UTC နာရီတစ်ကွက်အတွင်း တစ်ခါ** ကန့်သတ်သည်။ Credential ဖတ်ခြင်းမတိုင်မီ claim နှစ်ခုလုံး အောင်ရသည်။ အခြား instance ကို ပြန်ခေါ်လည်း ကန့်သတ်ချက် သက်ရောက်သည်။ Storage မသေချာခြင်း၊ အချိန်ကုန်ခြင်းရှိလျှင် ရပ်သည်။ |
| State / privacy | Deploy-specific store တွင် signed approval နှင့် `used` marker ကိုသာ ရေးသည်။ Site store တွင် UTC hour marker ကို ရေးသည်။ Approval ထဲတွင် Gmail purpose၊ site၊ context၊ deploy နှင့် စချိန်/ကုန်ချိန်သာ ပါသည်။ |
| Diagnostics | Function က body မပါသော HTTP 204 ကို ပြန်ပေးသည်။ Private log တွင် `gmailRefresh` နှင့် `gmailScope` အတွက် fixed status များကိုသာ ရေးသည်။ `gmailScope` PASS တွင် Google tokeninfo မှ `gmail.send` တစ်ခုတည်းနှင့် OAuth client identity တူညီမှု ပါဝင်သည်။ |

Gmail အတွက် Google token endpoint ကို refresh request တစ်ကြိမ် ပို့သည်။ Scope လျှော့တောင်းခြင်း မပြုပါ။ ရရှိသော access token ဖြင့် Google tokeninfo ကို POST လုပ်ပြီး `gmail.send` တစ်ခုတည်းနှင့် OAuth client audience ကို စစ်သည်။ Refresh response တွင် scope ပျောက်နေပါက tokeninfo မှ သက်သေ လိုအပ်သည်။ Token ကို URL တွင် မထည့်ပါ။ Redirect မလိုက်ပါ။ Gmail send endpoint သုံးထားခြင်း မရှိပါ။

**CB Pay Production destination / HMAC — NOT TESTED.** သင့်တော်သည့် release အဆင့်တွင် owner က official CB Pay app သို့မဟုတ် ဘဏ်မှတ်တမ်းကိုကြည့်ပြီး ဖော်ပြထားသော လက်ခံအကောင့်ကို တိုက်စစ်မည်။ Controlled QA တွင် plan ရွေးခြင်း၊ စနစ်အပြင်ဘက် ငွေလွှဲထားသကဲ့သို့ sample receipt တင်ခြင်း၊ Admin က စစ်ဆေးအတည်ပြုပြီးမှ သတ်မှတ်သက်တမ်းအတိုင်း access ရခြင်းနှင့် receipt တူ ထပ်တင်မှုကို လက်ရှိ workflow ဖြင့် စစ်ဆေးနိုင်သည်။

**Trust boundary** — Netlify operator၊ admin public-key pin နှင့် Blobs write/delete လုပ်နိုင်သူများကို ယုံကြည်ရသည်။ Production site အောက်က untrusted branch သို့မဟုတ် build က approval/markers ကို ပြင်နိုင်လျှင် မစပါနှင့်။ Dashboard invocation နှင့် private logs များကို ခွင့်ရှိသူများသာ အသုံးပြုနိုင်ကြောင်း၊ HTTP headers၊ body သို့မဟုတ် signed URLs ကို ထုတ်မယ့် debug tracing/log drains မရှိကြောင်း အရင်စစ်ရမည်။ Live platform access control နှင့် credential validity ကို local test က အတည်မပြုနိုင်ပါ။

## Controlled deployment အစီအစဉ်

1. Owner က ဤ review နှင့် exact diff ကို အတည်ပြုပြီး maintenance window တစ်ခု သတ်မှတ်ပါ။ Target site၊ လက်ရှိ published deploy၊ lock၊ rollback ခွင့်နှင့် customer flags သုံးခု OFF ကို တိုက်စစ်ပါ။ အပေါ်က baseline ပြောင်းထားပါက အဲဒီနေရာမှာ ရပ်ပါ။ Existing plan တွင် Scheduled Functions၊ Blobs နှင့် site permissions ရှိရမည်။
2. Locked production source မှ isolated artifact ပြင်ပါ။ Reviewed branch မှ `approval.mts`၊ `checks.mts`၊ `runtime.mts` ကို `ops/production-verifier/` သို့ overlay လုပ်ပါ။ `ykoc-credential-check.mts` တစ်ဖိုင်ကိုသာ `netlify/functions/` သို့ stage လုပ်ပါ။ Operator helper/test မပါရ။ Existing package versions၊ public file hashes၊ handlers နှင့် redirects ကို locked release နှင့် တိုက်စစ်ပါ။ ခြားနားချက်သည် private scheduled function တစ်ခုသာ ဖြစ်ရမည်။ QA release branch တစ်ခုလုံးကို မတင်ရ။
3. Gmail maintenance admin ၏ public-key fingerprint ကို owner က သီးခြားအတည်ပြုပါ။ Private key ကို owner ထိန်းချုပ်သည့် operator ထဲတွင် ထားပါ။ Canonical site ၏ Production / Functions scope တွင် `YKOC_VERIFIER_ADMIN_SPKI` နှင့် ယာယီ `YKOC_VERIFIER_ENABLED=true` ကို သတ်မှတ်ပါ။ Listening၊ MMK Payment နှင့် Customer Email flags သုံးခုလုံး OFF ရမည်။
4. Approved window အတွင်း အခြား deploy များ အလိုအလျောက် publish မဖြစ်နိုင်ကြောင်း စစ်ပြီး reviewed artifact ကိုသာ publish လုပ်ပါ။ Main merge မလိုပါ။ New deploy ID၊ site/context၊ private scheduled type၊ dashboard roles နှင့် public URL မှ function မခေါ်နိုင်ကြောင်း permit မထုတ်မီ စစ်ပါ။ Public route၊ unexpected file diff၊ access ပြဿနာ သို့မဟုတ် အပိုကုန်ကျစရိတ် တွေ့လျှင် ရပ်ပြီး rollback လုပ်ပါ။
5. သီးခြား private operator process တွင် `authorize.mts <exact-new-deploy-id>` ကို run ပါ။ Site-authorized Netlify session ကို process ထဲသို့ လုံခြုံစွာ bind လုပ်ပါ။ Owner operator မှ FD 3 ဖြင့် maintenance admin key ကိုပေးပါ။ User၊ shell history၊ command arguments သို့မဟုတ် CI logs ထဲ secrets မထည့်ပါနှင့်။ Helper က approval ကို private deploy store သို့ တိုက်ရိုက်တစ်ကြိမ်ရေးသည်။ Operator က ၁၂၀ စက္ကန့်အတွင်း Netlify dashboard ၏ **Run now** ကို တစ်ကြိမ် အသုံးပြုပါ။
6. Private log တွင် `YKOC_VERIFIER_RESULT` နှင့် Gmail status နှစ်ခုကိုသာ မှတ်တမ်းယူပါ။ 204 တစ်ခုတည်းဖြင့် PASS မသတ်မှတ်ပါနှင့်။ Marker ရေးပြီး စစ်ချက်မပြီးခြင်း၊ expiry သို့မဟုတ် provider error ဖြစ်လျှင် အလိုအလျောက် ထပ်မလုပ်ပါနှင့်။ နောက်ထပ် run အတွက် သီးခြား review/window လိုသည်။

## Cleanup နှင့် rollback

အောင်မြင်မှု၊ timeout၊ မှားယွင်းမှု အားလုံးအတွက် rollback target `6b1ac1a8c00227068251e70d` ကို ပြန် publish လုပ်ပြီး lock ပြန်စစ်ပါ။ Previous deploy ကိုရွေးခြင်းက function ကို current published site မှ ချက်ချင်း ဖယ်ရှားသည်။ Config ပြောင်းလဲမှုတစ်ခုတည်းကို runtime kill switch အဖြစ် အားမကိုးပါနှင့်။

Temporary verifier variables နှစ်ခုကို ဖယ်ရှားပါ။ Original customer flags သုံးခု OFF၊ original functions/public files နှင့် လက်ရှိ lock ကို အတည်ပြုပါ။ Reviewed deployment ၏ signed approval ကို ဖျက်ပါ။ ခွင့်ပြုသက်တမ်းကုန်ပြီး verifier ပါသော deploy သည် published မဖြစ်တော့မှ `used` marker ကို ဖျက်ပါ။ Hour marker ကို သက်ဆိုင်ရာ UTC နာရီကုန်ပြီးမှ ဖယ်ရှားပါ။ ဒီစစ်ဆေးမှုနှင့် သက်ဆိုင်သော keys များကိုသာ ဖယ်ရှားပါ။ Operator ဝင်ရောက်ခွင့်ယာယီ ထုတ်ထားပါက ရုပ်သိမ်းပါ။ သီးခြား administrative signing key ကို ယာယီသုံးထားပါက window အပြီး retire လုပ်ပါ။

## Execution evidence

- Node 24.24.0 တွင် scope ပြောင်းလဲမှုနှင့် သက်ဆိုင်သော synthetic tests **4/4 PASS**။ Production gate၊ signed Gmail approval၊ payment credentials မဖတ်ကြောင်းနှင့် local Netlify Blobs သုံးသော private scheduled adapter ၏ redaction / replay protection ကို စစ်ခဲ့သည်။ Test သုံး Google responses များသာ ပါဝင်သည်။
- Release QA CI #48724917022 သည် `2bfa576a4cdad4f19096d2ba0c322ed61d204db2` အတွက် ယခင် PASS ရလဒ်ဖြစ်သည်။

[Netlify Scheduled Functions](https://docs.netlify.com/build/functions/scheduled-functions/) · [Functions context](https://docs.netlify.com/build/functions/api/#deploy) · [Blobs conditional writes](https://docs.netlify.com/build/data-and-storage/netlify-blobs/) · [Google OAuth server flow](https://developers.google.com/identity/protocols/oauth2/web-server)
