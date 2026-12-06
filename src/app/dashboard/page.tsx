import { redirect } from "next/navigation";
import { getServerSession } from "@/lib/auth";

export default async function LegacyDashboardRedirectPage() {
  const user = await getServerSession();
  if (!user) {
    redirect("/");
  }
  redirect(user.role === "nodal" ? "/nodal" : "/department");
}
