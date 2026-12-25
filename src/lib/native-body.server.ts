/** Reads a JSON object body for native endpoints; returns null when invalid. */
export async function readNativeJson(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const body = await request.json();
    return body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export function str(value: unknown, max = 500): string {
  return String(value ?? "").trim().slice(0, max);
}
