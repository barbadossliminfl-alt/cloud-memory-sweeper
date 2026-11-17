const GATEWAY = "https://connector-gateway.lovable.dev/microsoft_onedrive";

export async function graph(path: string, init?: RequestInit): Promise<Response> {
  const lovable = process.env["LOVABLE_API_KEY"];
  const conn = process.env["MICROSOFT_ONEDRIVE_API_KEY"];
  if (!lovable || !conn) throw new Error("OneDrive is not connected");
  const headers = new Headers(init?.headers);
  headers.set("Authorization", `Bearer ${lovable}`);
  headers.set("X-Connection-Api-Key", conn);
  return fetch(`${GATEWAY}${path.startsWith("/") ? path : `/${path}`}`, { ...init, headers });
}

export async function graphJson<T>(path: string): Promise<T> {
  const res = await graph(path);
  if (!res.ok) {
    const body = await res.text();
    console.error(`OneDrive request failed [${res.status}]: ${body}`);
    throw new Error(`OneDrive request failed [${res.status}]`);
  }
  return res.json() as Promise<T>;
}
