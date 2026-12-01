/** TEMPORARY: actual generated Exam Center UI, synthetic browser-only payment
 * fixture. Accessible only in the private isolated QA project via team SSO. */
import type {Context} from "@netlify/functions";
import {QA_HTML} from "./_shared/qa-payment-fixed-html.mts";
export default async(req:Request,ctx:Context)=>{
 if(ctx.site.id!=="d96085af-9caa-470e-a39c-fd02cd2b0183"||ctx.account.id!=="6b00669b8ca1a2a210030417"||!ctx.user?.id||new URL(req.url).hostname!=="yekun-ui-private-preview.netlify.app"||req.method!=="GET")return new Response("Not found",{status:404,headers:{"Cache-Control":"private,no-store"}});
 return new Response(QA_HTML,{headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"private,no-store","X-Robots-Tag":"noindex,nofollow","Content-Security-Policy":"frame-ancestors 'none'; form-action 'none'; connect-src 'self'"}});
};
