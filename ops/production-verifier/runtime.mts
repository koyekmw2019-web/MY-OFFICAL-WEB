import { DEPLOY_ID, inApprovalWindow, readApproval, SITE } from "./approval.mts";
import { checkCb, checkGmail, type ReadEnv } from "./checks.mts";

type Context = { site?: { id?: string }; deploy?: { id?: string; context?: string; published?: boolean } };
type Control = {
  approval: () => Promise<string | null>;
  claimDeploy: () => Promise<boolean>;
  claimHour: (hour: number) => Promise<boolean>;
};
type Dependencies = {
  read: ReadEnv; controls: () => Promise<Control>; request: typeof fetch;
  seconds: () => number; audit: (outcome: object) => void;
};
const FLAGS = ["LISTENING_RELEASE_ENABLED", "EXAM_MMK_ENABLED", "EXAM_CUSTOMER_EMAIL_ENABLED"];

export async function run(context: Context, ops: Dependencies) {
  try {
    const deploy = context.deploy;
    if (context.site?.id !== SITE || deploy?.context !== "production" || deploy.published !== true ||
        !deploy.id || !DEPLOY_ID.test(deploy.id) || ops.read("YKOC_VERIFIER_ENABLED") !== "true") return;
    const publicKey = ops.read("YKOC_VERIFIER_ADMIN_SPKI");
    if (!publicKey || FLAGS.some(k => ![undefined, "", "false", "0"].includes(ops.read(k)))) return;
    const now = ops.seconds();
    const date = new Date(now * 1000);
    // Run now is the only intended invocation. Reserve the entire annual scheduled day for a no-op.
    if (date.getUTCMonth() === 0 && date.getUTCDate() === 1) return;
    const control = await ops.controls();
    const approval = readApproval(await control.approval(), publicKey, deploy.id, ops.seconds());
    if (!approval) return;
    // Atomic, durable limits. A failed/uncertain write or timed-out check burns this execution.
    if (!await control.claimDeploy()) return;
    if (!await control.claimHour(Math.floor(ops.seconds() / 3600))) {
      ops.audit({ event: "YKOC_VERIFIER_RATE_LIMITED" });
      return;
    }
    if (!inApprovalWindow(approval, ops.seconds())) return;
    const cb = checkCb(ops.read, approval);
    const gmail = await checkGmail(ops.read, ops.request);
    ops.audit({ event: "YKOC_VERIFIER_RESULT", ...gmail, ...cb });
  } catch {
    ops.audit({ event: "YKOC_VERIFIER_UNAVAILABLE" });
  }
}
