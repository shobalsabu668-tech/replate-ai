/**
 * Domain errors and their mapping from PostgreSQL errors.
 *
 * Workflow functions raise `P0001` with a machine-readable code in `message`
 * and a user-facing explanation in `detail` (see private.fail()). Constraint
 * violations are mapped to safe, generic messages — raw database errors are
 * never shown to users.
 */
export class DomainError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status = 400,
  ) {
    super(message);
    this.name = "DomainError";
  }
}

export const NotFoundError = (what = "Record") => new DomainError("not_found", `${what} not found.`, 404);
export const ForbiddenError = (message = "You do not have permission to do that.") =>
  new DomainError("not_authorized", message, 403);

const CONSTRAINT_MESSAGES: Record<string, string> = {
  donation_offers_one_pending_per_pair_idx: "There is already a pending offer or request for this recipient and listing.",
  donations_one_active_per_listing_idx: "This food has already been allocated.",
  demand_observations_unique_idx: "An observation for this menu item and date already exists.",
  organization_members_one_org_per_user: "Your account already belongs to an organization.",
  handover_confirmations_donation_id_party_key: "Your organization has already confirmed this handover.",
  impact_records_donation_id_key: "This donation has already been counted.",
  food_listings_window: "The collection deadline must be after the available-from time.",
  waste_logs_quantities: "Served plus discarded cannot exceed the prepared quantity.",
  demand_observations_quantities: "Served plus discarded cannot exceed the prepared quantity.",
  recipient_capabilities_window: "Pickup hours must end after they start.",
  recipient_capabilities_some_capacity: "Set a receiving capacity in kilograms or portions.",
  recipient_capabilities_accepts_something: "Select at least one accepted food category.",
  organizations_coordinates_pair: "Provide both latitude and longitude, or neither.",
  food_listings_coordinates_pair: "Provide both latitude and longitude, or neither.",
};

interface PgLikeError {
  code?: string;
  message?: string;
  detail?: string;
  constraint_name?: string;
  constraint?: string;
}

function isPgError(e: unknown): e is PgLikeError {
  return typeof e === "object" && e !== null && "code" in e && typeof (e as PgLikeError).code === "string";
}

export function toDomainError(error: unknown): DomainError {
  if (error instanceof DomainError) return error;
  if (isPgError(error)) {
    const constraint = error.constraint_name ?? error.constraint ?? "";
    switch (error.code) {
      case "P0001": {
        const code = error.message ?? "error";
        const status = code === "not_found" ? 404 : code === "not_authorized" || code === "not_authenticated" ? 403 : 400;
        return new DomainError(code, error.detail ?? "The request could not be completed.", status);
      }
      case "23505":
        return new DomainError("conflict", CONSTRAINT_MESSAGES[constraint] ?? "This record already exists.", 409);
      case "23514":
        return new DomainError("invalid_input", CONSTRAINT_MESSAGES[constraint] ?? "Some values are outside the allowed range.");
      case "23503":
        return new DomainError("invalid_input", "A referenced record does not exist.");
      case "23502":
        return new DomainError("invalid_input", "A required value is missing.");
      case "22P02":
      case "22007":
      case "22008":
        return new DomainError("invalid_input", "Some values have an invalid format.");
      case "42501":
        return new DomainError("not_authorized", "You do not have permission to do that.", 403);
      case "40001":
      case "40P01":
        return new DomainError("conflict", "Another change happened at the same time. Please try again.", 409);
    }
  }
  return new DomainError("internal_error", "Something went wrong. Please try again.", 500);
}

export type ActionResult<T = undefined> =
  | { ok: true; data: T; message?: string }
  | { ok: false; error: string; code?: string; fieldErrors?: Record<string, string[]> };

export function actionError(error: unknown): { ok: false; error: string; code: string } {
  const d = toDomainError(error);
  return { ok: false, error: d.message, code: d.code };
}
