import { NextRequest, NextResponse } from "next/server";

const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://127.0.0.1:8000";

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const symbol = searchParams.get("symbol");
  const interval = searchParams.get("interval");
  const limit = searchParams.get("limit") ?? "500";

  if (!symbol || !interval) {
    return NextResponse.json({ error: "Missing symbol or interval" }, { status: 400 });
  }

  const upstream = new URL("/api/binance/klines", API_BASE_URL);
  upstream.searchParams.set("symbol", symbol);
  upstream.searchParams.set("interval", interval);
  upstream.searchParams.set("limit", limit);

  try {
    const response = await fetch(upstream, { cache: "no-store" });
    if (!response.ok) {
      return NextResponse.json([], {
        status: 200,
        headers: {
          "Cache-Control": "no-store, max-age=0, must-revalidate",
          "x-marketmind-source": "empty-fallback",
        },
      });
    }

    const body = await response.text();
    return new NextResponse(body, {
      status: 200,
      headers: {
        "Content-Type": response.headers.get("content-type") ?? "application/json",
        "Cache-Control": "no-store, max-age=0, must-revalidate",
      },
    });
  } catch {
    return NextResponse.json([], {
      status: 200,
      headers: {
        "Cache-Control": "no-store, max-age=0, must-revalidate",
        "x-marketmind-source": "empty-fallback",
      },
    });
  }
}
