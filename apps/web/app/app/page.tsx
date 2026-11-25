import { redirect } from "next/navigation";
import { getAppContext } from "@/lib/auth";
import { homePathFor } from "@/lib/auth/guards";

export default async function AppIndex() {
  redirect(homePathFor(await getAppContext()));
}
