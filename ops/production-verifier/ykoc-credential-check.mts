// Reviewed template. The release operator stages this one file under netlify/functions
// on the controlled production artifact only. Both directories are two levels from the root.
import type { Context } from "@netlify/functions";
import { env } from "../../netlify/functions/_shared/env.mts";
import { STORE } from "../../ops/production-verifier/approval.mts";
import { run } from "../../ops/production-verifier/runtime.mts";

export const config = { schedule: "0 0 1 1 *" };

export default async function handler(_request: Request, context: Context) {
  await run(context, {
    read: env,
    seconds: () => Math.floor(Date.now() / 1000),
    request: fetch,
    audit: outcome => console.info(JSON.stringify(outcome)),
    controls: async () => {
      const { getDeployStore, getStore } = await import("@netlify/blobs");
      const local = getDeployStore({ name: STORE, consistency: "strong" });
      const limits = getStore({ name: STORE, consistency: "strong" });
      return {
        approval: () => local.get("approval"),
        claimDeploy: async () => (await local.set("used", "1", { onlyIfNew: true })).modified === true,
        claimHour: async hour => (await limits.set("hour/" + hour, "1", { onlyIfNew: true })).modified === true,
      };
    },
  });
  return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
}
