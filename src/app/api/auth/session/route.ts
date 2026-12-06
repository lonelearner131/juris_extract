import { NextResponse } from "next/server";
import { getServerSession } from "@/lib/auth";

export async function GET() {
  const user = await getServerSession();
  return NextResponse.json({
    authenticated: Boolean(user),
    user,
  });
}
