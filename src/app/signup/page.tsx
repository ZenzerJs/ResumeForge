import { redirect } from "next/navigation";
import { resolvePostLoginRedirect } from "@/lib/security/login-redirect";

export default async function SignupPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const target = resolvePostLoginRedirect({
    get(name) {
      const value = params[name];
      return (Array.isArray(value) ? value[0] : value) ?? null;
    },
  });
  if (target !== "/") redirect(`/login?mode=signup&next=${encodeURIComponent(target)}`);
  redirect("/login?mode=signup");
}
