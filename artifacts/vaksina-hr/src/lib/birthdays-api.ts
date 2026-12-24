import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

export type MyBirthDate = { birthDate: string | null; hasEmployee: boolean; shouldAsk: boolean };

export type BirthdayPerson = {
  userId: number;
  fullName: string;
  role: string;
  roleLabel: string;
  position: string;
  department: string;
  location: string;
  workplace: "ofis" | "dorixona";
  notifyScope: "office" | "pharmacy" | "self";
  telegramLinked: boolean;
  status: string;
  birthDate: string | null;
  daysToBirthday: number | null;
};

export type BirthdaysAdmin = {
  today: string;
  summary: { total: number; filled: number; missing: number; todayCount: number; weekCount: number };
  people: BirthdayPerson[];
};

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api${path}`, {
    credentials: "include",
    headers: {
      Accept: "application/json",
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...init?.headers,
    },
    ...init,
  });
  if (!res.ok) {
    let message = res.statusText;
    try {
      const body = await res.json();
      if (body?.error) message = body.error;
    } catch {
      /* ignore */
    }
    throw new Error(message || `Xato ${res.status}`);
  }
  return res.json() as Promise<T>;
}

const MY_KEY = ["me", "birth-date"] as const;
const ADMIN_KEY = ["admin", "birthdays"] as const;

export function useMyBirthDate(enabled = true) {
  return useQuery({
    queryKey: MY_KEY,
    queryFn: () => apiFetch<MyBirthDate>("/me/birth-date"),
    enabled,
    staleTime: 5 * 60_000,
  });
}

export function useSaveMyBirthDate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (birthDate: string | null) =>
      apiFetch<{ ok: true; birthDate: string | null }>("/me/birth-date", {
        method: "PATCH",
        body: JSON.stringify({ birthDate }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: MY_KEY });
      qc.invalidateQueries({ queryKey: ADMIN_KEY });
      qc.invalidateQueries({ queryKey: ["skladlar"] });
    },
  });
}

export function useBirthdaysAdmin(enabled = true) {
  return useQuery({
    queryKey: ADMIN_KEY,
    queryFn: () => apiFetch<BirthdaysAdmin>("/admin/birthdays"),
    enabled,
  });
}

export function useSetBirthDateAdmin() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, birthDate }: { userId: number; birthDate: string | null }) =>
      apiFetch<{ ok: true; birthDate: string | null }>(`/admin/birthdays/${userId}`, {
        method: "PATCH",
        body: JSON.stringify({ birthDate }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ADMIN_KEY });
      qc.invalidateQueries({ queryKey: ["skladlar"] });
    },
  });
}

export function formatBirthDate(ymd: string | null): string {
  if (!ymd) return "—";
  const [y, m, d] = ymd.split("-");
  return `${d}.${m}.${y}`;
}

const MONTHS_UZ = [
  "yanvar",
  "fevral",
  "mart",
  "aprel",
  "may",
  "iyun",
  "iyul",
  "avgust",
  "sentabr",
  "oktabr",
  "noyabr",
  "dekabr",
];

export function formatBirthDateLong(ymd: string | null): string {
  if (!ymd) return "";
  const [y, m, d] = ymd.split("-").map(Number);
  return `${d}-${MONTHS_UZ[(m || 1) - 1]}, ${y}`;
}
