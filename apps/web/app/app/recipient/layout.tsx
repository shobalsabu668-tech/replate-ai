import { requireOrgKind } from "@/lib/auth/guards";

/** Server-side role gate: only members of recipient organizations may enter /app/recipient. */
export default async function RecipientLayout({ children }: LayoutProps<"/app/recipient">) {
  await requireOrgKind("recipient");
  return children;
}
