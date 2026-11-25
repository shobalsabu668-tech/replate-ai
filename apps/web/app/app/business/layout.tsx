import { requireOrgKind } from "@/lib/auth/guards";

/** Server-side role gate: only members of food businesses may enter /app/business. */
export default async function BusinessLayout({ children }: LayoutProps<"/app/business">) {
  await requireOrgKind("business");
  return children;
}
