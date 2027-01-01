export async function api<T>(path: string, body?: unknown): Promise<T> {
  const response = await fetch(path, body === undefined ? {} : {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  }).catch(() => { throw new Error("Can’t reach Corker. Check your connection and try again."); });
  const result = (await response.json().catch(() => { throw new Error("Corker didn’t answer. Try again in a moment."); })) as T & { error?: string };
  if (!response.ok) throw new Error(result.error ?? "Couldn’t open the room. Try again.");
  return result;
}

const NAME_KEY = "corker.name";
export const savedName = () => { try { return localStorage.getItem(NAME_KEY) ?? ""; } catch { return ""; } };
export const saveName = (name: string) => { try { localStorage.setItem(NAME_KEY, name); } catch { /* this visit only */ } };
