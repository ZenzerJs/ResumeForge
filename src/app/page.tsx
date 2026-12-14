import { cookies } from "next/headers";
import { preload } from "react-dom";
import { getDashboardStats } from "@/lib/db/stats";
import { HomeLanding } from "@/components/landing/home-landing";
import { isDemoMode } from "@/lib/demo-mode";
import { sessionIsCurrent } from "@/lib/security/auth-request";
import { getSessionCookieName, readSessionToken } from "@/lib/security/session";

export const dynamic = "force-dynamic";

const HERO_PRELOAD_IMAGES = [
  "/landing/hero-1.avif",
  "/landing/hero-2.avif",
  "/landing/hero-3.avif",
  "/landing/hero-4.avif",
  "/landing/hero-5.avif",
] as const;

export default async function Home() {
  for (const href of HERO_PRELOAD_IMAGES) {
    preload(href, { as: "image", type: "image/avif", fetchPriority: "high" });
  }
  const token = (await cookies()).get(getSessionCookieName())?.value;
  const session = await sessionIsCurrent(await readSessionToken(token));
  const stats = await getDashboardStats(session?.userId);
  return <HomeLanding initialStats={stats} demoMode={isDemoMode()} />;
}
