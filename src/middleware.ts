import { NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE_NAME, verifySessionToken } from "@/lib/auth";

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const token = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  const user = await verifySessionToken(token);

  if (pathname === "/dashboard") {
    if (!user) {
      return NextResponse.redirect(new URL("/", req.url));
    }
    return NextResponse.redirect(
      new URL(user.role === "nodal" ? "/nodal" : "/department", req.url),
    );
  }

  const isNodalRoute =
    pathname.startsWith("/nodal") ||
    pathname.startsWith("/upload") ||
    pathname.startsWith("/review");

  if (isNodalRoute) {
    if (!user) {
      return NextResponse.redirect(new URL("/", req.url));
    }
    if (user.role !== "nodal") {
      return NextResponse.redirect(new URL("/department", req.url));
    }
  }

  if (pathname.startsWith("/department")) {
    if (!user) {
      return NextResponse.redirect(new URL("/", req.url));
    }
    if (user.role !== "department") {
      return NextResponse.redirect(new URL("/nodal", req.url));
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/dashboard", "/nodal/:path*", "/department/:path*", "/upload/:path*", "/review/:path*"],
};
