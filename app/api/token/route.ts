import { NextResponse } from "next/server";

export async function GET() {
  return NextResponse.json(
    { error: "Use /api/live-token for short-lived Gemini Live access." },
    { status: 410 },
  );
}
