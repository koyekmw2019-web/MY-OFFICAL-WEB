import { getUser } from "@netlify/identity";

export async function requireUser() {
  const user = await getUser();
  if (!user) throw new Response("Unauthorized", { status: 401 });
  return user;
}

export async function requireAdmin() {
  const user = await requireUser();
  // Identity omits roles for ordinary members. Only a well-formed role array
  // explicitly containing admin may authorize privileged endpoints.
  const roles: unknown = user.roles;
  if (!Array.isArray(roles) || !roles.every(role => typeof role === "string") ||
      !roles.includes("admin")) throw new Response("Forbidden", { status: 403 });
  return user;
}

export function asResponse(error: unknown) {
  if (error instanceof Response) return error;
  console.error(error);
  return Response.json({ error: error instanceof Error ? error.message : "Unexpected error" }, { status: 500 });
}
