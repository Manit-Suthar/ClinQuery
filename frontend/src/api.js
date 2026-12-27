export const api = import.meta.env.VITE_API_URL || "http://127.0.0.1:8000";

export async function request(path, body) {
  const response = await fetch(api + path, {
    signal: AbortSignal.timeout(35000),
    ...(body && {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  });
  const data = await response.json();
  if (!response.ok)
    throw Object.assign(new Error(data.detail || "Request failed"), {
      status: response.status,
    });
  return data;
}
