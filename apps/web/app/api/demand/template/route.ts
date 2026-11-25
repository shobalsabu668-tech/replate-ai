import { CSV_TEMPLATE } from "@/lib/domain/forecast/csv";

export const dynamic = "force-static";

/** Downloadable CSV template for historical demand uploads (example rows only). */
export function GET() {
  return new Response(`${CSV_TEMPLATE}\n`, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": 'attachment; filename="replate-demand-template.csv"',
    },
  });
}
