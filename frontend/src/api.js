export const api = (
  import.meta.env.VITE_API_URL ||
  (import.meta.env.DEV ? "http://127.0.0.1:8000" : "")
).replace(/\/$/, "");

export async function request(path, body, options = {}) {
  const binary = body instanceof Blob;
  const response = await fetch(api + path, {
    signal: AbortSignal.timeout(
      binary || path === "/intelligence/analyze" ? 210000 : 35000,
    ),
    headers: {
      ...(body && !binary && { "Content-Type": "application/json" }),
      ...options.headers,
    },
    ...(body && { method: "POST", body: binary ? body : JSON.stringify(body) }),
  });
  const data = await response
    .json()
    .catch(() => ({ detail: "The service returned an unreadable response." }));
  if (!response.ok || data.detail)
    throw Object.assign(new Error(data.detail || "Request failed"), {
      status: response.status,
    });
  const runId = response.headers.get("X-ClinQuery-Run");
  return runId ? { ...data, runId } : data;
}

// Exchange the short-lived, single-use launcher fragment on this origin only.
export async function localSession() {
  if (!location.hash.startsWith("#launch=")) return "";
  const ticket = location.hash.slice(8);
  history.replaceState(null, "", location.pathname);
  if (api || location.hostname !== "127.0.0.1") return "";
  const result = await request(
    "/local-session",
    {},
    { headers: { "X-Launch-Ticket": ticket } },
  );
  return result.token;
}

export async function downloadReceipt(load, entry) {
  const receipt = await load("/research/receipt", entry.body, {
    headers: { "X-ClinQuery-Run": entry.runId },
  });
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(receipt, null, 2)], { type: "application/json" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = "clinquery-research-receipt.json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
