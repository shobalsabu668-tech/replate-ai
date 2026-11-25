import type { Metadata } from "next";
import { LegalPage } from "@/components/marketing/legal";

export const metadata: Metadata = { title: "Terms", description: "Terms of use for the REPLATE AI prototype." };

export default function TermsPage() {
  return (
    <LegalPage
      title="Terms of use"
      updated="25 November 2026"
      intro="By using REPLATE AI you agree to these terms. The platform coordinates voluntary food donations between organizations; it does not buy, sell, store or transport food."
      sections={[
        ["Eligibility and verification", [
          "Organizations must provide accurate information. Platform administrators may verify, reject or suspend organizations, and may remove listings that breach these terms.",
        ]],
        ["Food safety", [
          "The donating business is solely responsible for the safety, labelling and allergen declaration of the food it lists, and for complying with the food hygiene and donation laws that apply to it.",
          "Recipient organizations are responsible for deciding whether to accept food and for handling it safely after collection.",
          "REPLATE AI's suggestions — including forecasts, photo classification, allergen hints and match scores — are decision support only. They do not guarantee that food is safe, fresh or free from any allergen.",
        ]],
        ["Accuracy of records", [
          "Both parties must confirm handovers truthfully. Deliberately inaccurate confirmations or listings may lead to suspension.",
        ]],
        ["Forecasts and analytics", [
          "Forecasts are statistical estimates based on the data you provide and may be wrong. Figures marked as estimates or computed from synthetic demo data must not be presented as verified results.",
        ]],
        ["Availability", [
          "The prototype is provided as-is, without warranty, and may change or be unavailable at any time.",
        ]],
        ["Contact", ["legal@replate.example — placeholder address for the hackathon prototype."]],
      ]}
    />
  );
}
