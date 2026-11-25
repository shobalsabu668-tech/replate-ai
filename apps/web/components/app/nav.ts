import {
  BarChart3,
  Building2,
  ClipboardList,
  Flag,
  HandHeart,
  LayoutDashboard,
  ListChecks,
  Package,
  PackagePlus,
  ScrollText,
  Settings,
  SlidersHorizontal,
  Sparkles,
  Target,
  TrendingUp,
  Truck,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Additional path prefixes that also mark this item active. */
  match?: "exact" | "prefix";
  exclude?: string[];
}

export interface NavGroup {
  label?: string;
  items: NavItem[];
}

export const BUSINESS_NAV: NavGroup[] = [
  {
    items: [
      { href: "/app/business/overview", label: "Overview", icon: LayoutDashboard, match: "exact" },
      { href: "/app/business/surplus", label: "Surplus Food", icon: Package, exclude: ["/app/business/surplus/new"] },
      { href: "/app/business/surplus/new", label: "Add Food", icon: PackagePlus, match: "exact" },
      { href: "/app/business/donations", label: "Donations", icon: HandHeart },
    ],
  },
  {
    label: "Intelligence",
    items: [
      { href: "/app/business/forecasts", label: "Forecasting", icon: TrendingUp },
      { href: "/app/business/waste-logs", label: "Waste Logs", icon: ClipboardList },
      { href: "/app/business/analytics", label: "Analytics", icon: BarChart3 },
      { href: "/app/assistant", label: "AI Analyst", icon: Sparkles },
    ],
  },
  { items: [{ href: "/app/settings", label: "Organization Settings", icon: Settings }] },
];

export const RECIPIENT_NAV: NavGroup[] = [
  {
    items: [
      { href: "/app/recipient/overview", label: "Overview", icon: LayoutDashboard, match: "exact" },
      { href: "/app/recipient/matches", label: "Available Food", icon: Target },
      { href: "/app/recipient/donations", label: "Donations & Pickups", icon: Truck },
      { href: "/app/recipient/impact", label: "Impact", icon: BarChart3 },
      { href: "/app/assistant", label: "AI Analyst", icon: Sparkles },
    ],
  },
  { items: [{ href: "/app/settings", label: "Organization Settings", icon: Settings }] },
];

export const ADMIN_NAV: NavGroup[] = [
  {
    items: [
      { href: "/admin", label: "Platform overview", icon: LayoutDashboard, match: "exact" },
      { href: "/admin/organizations", label: "Organizations", icon: Building2 },
      { href: "/admin/listings", label: "Listings", icon: ListChecks },
      { href: "/admin/donations", label: "Donations", icon: HandHeart },
      { href: "/admin/reports", label: "Reported issues", icon: Flag },
      { href: "/admin/audit-logs", label: "Audit log", icon: ScrollText },
      { href: "/admin/settings", label: "Platform settings", icon: SlidersHorizontal },
    ],
  },
];

export function isActive(item: NavItem, pathname: string): boolean {
  if (item.exclude?.some((e) => pathname === e || pathname.startsWith(`${e}/`))) return false;
  if (item.match === "exact") return pathname === item.href;
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}
