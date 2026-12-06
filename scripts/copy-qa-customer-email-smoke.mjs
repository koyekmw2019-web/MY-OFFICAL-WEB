import {copyFileSync} from "node:fs";
// QA-only fixture. Never copy it into a different hosted Netlify site.
// Local build may validate the page without any hosted credentials.
const qaSite="4e0617aa-6b7e-4c8a-b0ca-601122c2b852";
if(process.env.NETLIFY && process.env.SITE_ID!==qaSite){
  console.log("Customer email QA smoke page: excluded from a non-QA site.");
}else{
  copyFileSync("qa/customer-email-smoke.html","dist/qa-customer-email-smoke.html");
  console.log("Customer email synthetic smoke page: copied only after release validation.");
}
