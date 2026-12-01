import { requireUser, asResponse } from "./_shared/auth.mts";
import { getDatabase } from "@netlify/database";
import { FIXED_MMK_PRICES } from "./_shared/payment-quote.mts";
import { japanBanks, cbConfig, quoteSchemaReady } from "./_shared/payment-config.mts";
export default async (req: Request) => {
  try {
    if (req.method !== "GET") return new Response("Method not allowed", { status: 405 });
    await requireUser();
    try {
      const banks=japanBanks();
      // A check failure must not block legacy Japan checkout.
      let mmkAvailable=false;
      try { mmkAvailable=!!cbConfig()&&await quoteSchemaReady(getDatabase()); } catch {}
      return Response.json({banks,mmkAvailable,...(mmkAvailable?{mmkPrices:FIXED_MMK_PRICES}:{})},{headers:{"Cache-Control":"private, no-store"}});
    }
    catch { return Response.json({ error: "Bank account configuration is invalid" }, { status: 500 }); }
  } catch (e) { return asResponse(e); }
};
