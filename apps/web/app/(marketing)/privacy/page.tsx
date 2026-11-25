import type { Metadata } from "next";
import { LegalPage } from "@/components/marketing/legal";

export const metadata: Metadata = { title: "Privacy", description: "How the REPLATE AI prototype handles personal and organizational information." };

export default function PrivacyPage() {
  return (
    <LegalPage
      title="Privacy policy"
      updated="25 November 2026"
      intro="REPLATE AI processes the minimum information needed to coordinate food donations between organizations and to measure their outcomes."
      sections={[
        ["Information we collect", [
          "Account information: your name, email address and a password (stored only as a salted hash by our authentication provider).",
          "Organization information: name, type, contact person, email, phone, address, optional coordinates, and — for recipients — receiving capacity, accepted food categories, dietary requirements and handling capabilities.",
          "Operational records you create: food listings and photos, demand and preparation history, waste logs, offers, donations, pickup and handover confirmations, and reported issues.",
        ]],
        ["How information is shared", [
          "Your organization's private operational data (demand history, waste logs, forecasts) is visible only to members of your organization and to platform administrators investigating problems.",
          "Verified recipients can see open listings, including the pickup address. Businesses see a directory of verified recipients with name, type, city, capabilities and coordinates rounded to about one kilometre.",
          "Contact details are visible to another organization only when you are both involved in an offer or donation.",
        ]],
        ["AI providers", [
          "If the operator configures an external language-model provider (Anthropic), the AI Analyst sends your question and aggregated, organization-scoped figures — not contact details — to that provider to produce an answer. Photo assistance sends the selected photo. Without that configuration, no data leaves the platform for AI processing.",
        ]],
        ["Retention and deletion", [
          "Donation and impact records are kept to preserve an accurate history. Audit logs record who changed what and when. Contact the operator to request deletion of your account; historical records may be retained in anonymized form.",
        ]],
        ["Security", [
          "Data is protected with database row-level security, role-based permissions, encrypted connections and audit logging. No system is perfectly secure; please report any concern through the in-app report feature.",
        ]],
        ["Contact", ["privacy@replate.example — placeholder address for the hackathon prototype."]],
      ]}
    />
  );
}
