import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createSessionToken, getSessionCookieOptions } from "@/lib/auth";
import {
  authenticateDepartmentOfficer,
  authenticateNodalOfficer,
} from "@/lib/departments";
import type { SessionUser } from "@/lib/types";

const LoginSchema = z.object({
  loginType: z.enum(["nodal", "department"]),
  username: z.string().min(1),
  password: z.string().min(1),
  departmentId: z.string().optional(),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = LoginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { status: "error", error: "Please enter valid login credentials." },
        { status: 400 },
      );
    }

    const { loginType, username, password, departmentId } = parsed.data;
    let sessionUser: SessionUser | null = null;
    let redirectTo = "/";

    if (loginType === "nodal") {
      const nodal = authenticateNodalOfficer(username, password);
      if (!nodal) {
        return NextResponse.json(
          { status: "error", error: "Invalid State Nodal Officer ID or password." },
          { status: 401 },
        );
      }
      sessionUser = {
        role: "nodal",
        username: nodal.username,
        displayName: nodal.officerName,
        designation: nodal.designation,
      };
      redirectTo = "/nodal";
    } else {
      const dept = authenticateDepartmentOfficer(username, password, departmentId);
      if (!dept) {
        return NextResponse.json(
          {
            status: "error",
            error: "Invalid Karnataka Department Officer credentials or mismatched department.",
          },
          { status: 401 },
        );
      }
      sessionUser = {
        role: "department",
        username: dept.username,
        displayName: dept.officerName,
        designation: dept.designation,
        departmentId: dept.id,
        departmentName: dept.name,
        departmentShortCode: dept.shortCode,
      };
      redirectTo = "/department";
    }

    const token = await createSessionToken(sessionUser);
    const response = NextResponse.json({
      status: "success",
      user: sessionUser,
      redirectTo,
    });
    response.cookies.set({
      ...getSessionCookieOptions(),
      value: token,
    });
    return response;
  } catch {
    return NextResponse.json(
      { status: "error", error: "Unable to process sign-in request." },
      { status: 500 },
    );
  }
}
