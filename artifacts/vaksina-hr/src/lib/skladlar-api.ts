import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

export type SkladTodayStatus = "ishda" | "ketgan" | "kelmagan" | "sababli";

export type SkladStaff = {
  userId: number;
  employeeId: number | null;
  fullName: string;
  role: string;
  roleLabel: string;
  position: string;
  phone: string | null;
  status: string;
  isHead: boolean;
  telegramLinked: boolean;
  birthDate: string | null;
  daysToBirthday: number | null;
  today: { status: SkladTodayStatus; late: boolean; checkIn: string | null; checkOut: string | null };
};

export type Sklad = {
  key: "tamojni" | "omborxona";
  name: string;
  departmentId: number;
  summary: { total: number; present: number; absent: number; excused: number };
  staff: SkladStaff[];
};

export type SkladlarOverview = {
  today: string;
  head: { userId: number; fullName: string; title: string } | null;
  canEditBirthDate: boolean;
  sklads: Sklad[];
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

const OVERVIEW_KEY = ["skladlar", "overview"] as const;

export function useSkladlar(enabled = true) {
  return useQuery({
    queryKey: OVERVIEW_KEY,
    queryFn: () => apiFetch<SkladlarOverview>("/skladlar"),
    enabled,
    refetchInterval: 60_000,
  });
}

export function useSetStaffBirthDate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, birthDate }: { userId: number; birthDate: string | null }) =>
      apiFetch<{ ok: true; birthDate: string | null }>(`/skladlar/staff/${userId}/birth-date`, {
        method: "PATCH",
        body: JSON.stringify({ birthDate }),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: OVERVIEW_KEY }),
  });
}

export { formatBirthDate } from "./birthdays-api";
