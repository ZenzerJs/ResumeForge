import { NextResponse } from "next/server";
import { getPublicAuthCapabilities } from "@/lib/auth/providers-config";

export function GET() {
  return NextResponse.json(getPublicAuthCapabilities(), {
    headers: { "cache-control": "no-store" },
  });
}
