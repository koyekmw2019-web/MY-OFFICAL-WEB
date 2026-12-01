import { getDatabase } from "@netlify/database";
import { verifyRequestOrigin } from "@netlify/identity";
import { requireUser, asResponse } from "./_shared/auth.mts";
import { cbConfig, quoteSchemaReady } from "./_shared/payment-config.mts";
import { fetchSbiRate, signQuote, publicQuote } from "./_shared/payment-quote.mts";
import { PLAN_PRICE } from "./_shared/security.mts";

export default async (req: Request) => {
  const headers = {"Cache-Control":"private, no-store"};
  try {
    if (req.method !== "POST") return new Response("Method not allowed", {status:405,headers});
    const user = await requireUser();
    verifyRequestOrigin(req);
    const {plan} = await req.json();
    if (typeof plan !== "string" || !Object.hasOwn(PLAN_PRICE,plan)) return Response.json({error:"Invalid plan"},{status:400,headers});
    const config = cbConfig();
    if (!config || !await quoteSchemaReady(getDatabase())) return Response.json({error:"Myanmar payment is temporarily unavailable"},{status:503,headers});
    try {
      const rate = await fetchSbiRate(config.rateUrl);
      const {quote,token} = signQuote(user.id,plan,rate,config.destination,config.secret);
      return Response.json({quote:publicQuote(quote),destination:quote.destination,token},{headers});
    } catch {
      return Response.json({error:"SBI Remit rate unavailable. Please try again later."},{status:503,headers});
    }
  } catch (e) { return asResponse(e); }
};
