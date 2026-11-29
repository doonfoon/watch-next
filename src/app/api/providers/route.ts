import { NextResponse } from "next/server";
import { getProviderList, posterUrl, TmdbBusyError, TmdbConfigError } from "@/lib/tmdb";

/** GET /api/providers?region=US → the country's streaming services, most popular first. */
export async function GET(req: Request) {
  const region = (new URL(req.url).searchParams.get("region") ?? "US").toUpperCase();
  if (!/^[A-Z]{2}$/.test(region)) return NextResponse.json({ error: "Invalid region" }, { status: 400 });
  try {
    const list = await getProviderList(region);
    return NextResponse.json({
      providers: list.slice(0, 40).map((p) => ({ id: p.provider_id, name: p.provider_name, logo: posterUrl(p.logo_path, "w92") })),
    });
  } catch (err) {
    const status = err instanceof TmdbConfigError ? 500 : err instanceof TmdbBusyError ? 503 : 502;
    return NextResponse.json({ error: (err as Error).message }, { status });
  }
}
