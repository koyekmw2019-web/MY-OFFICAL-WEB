import { requireUser, asResponse } from "./_shared/auth.mts";
import { japanBanks, cbConfig } from "./_shared/payment-config.mts";
export default async (req: Request) => {
  try {
    if (req.method !== "GET") return new Response("Method not allowed", { status: 405 });
    await requireUser();
    try { return Response.json({banks:japanBanks(),mmkAvailable:!!cbConfig()},{headers:{"Cache-Control":"private, no-store"}}); }
    catch { return Response.json({ error: "Bank account configuration is invalid" }, { status: 500 }); }
  } catch (e) { return asResponse(e); }
};
