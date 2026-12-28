export const api = import.meta.env.VITE_API_URL || "http://127.0.0.1:8000";

export async function request(path, body, options = {}) {
  const response = await fetch(api + path, {
    signal: AbortSignal.timeout(35000),
    ...(body && {
      method: "POST",
      headers: { "Content-Type": "application/json", ...options.headers },
      body: JSON.stringify(body),
    }),
  });
  const data = await response.json();
  if (!response.ok)
    throw Object.assign(new Error(data.detail || "Request failed"), {
      status: response.status,
    });
  if (path === "/query") return { ...data, runId: response.headers.get("X-ClinQuery-Run") };
  return data;
}
