export function getBackendApiUrl(): string | null {
  const raw = process.env.BACKEND_API_URL?.trim();
  if (!raw) return null;
  return raw.replace(/\/+$/, "");
}

export async function proxyToBackend(
  backendPath: string,
  init?: RequestInit,
): Promise<Response> {
  const baseUrl = getBackendApiUrl();
  if (!baseUrl) {
    throw new Error("BACKEND_API_URL is not configured");
  }
  const target = `${baseUrl}${backendPath.startsWith("/") ? "" : "/"}${backendPath}`;
  return fetch(target, init);
}
