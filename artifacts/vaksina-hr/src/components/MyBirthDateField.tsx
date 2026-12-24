import { useEffect, useState } from "react";
import { Cake, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { useMyBirthDate, useSaveMyBirthDate } from "@/lib/birthdays-api";

/** Profil: o‘z tug‘ilgan kunini kiritish (parol o‘zgartirishdan alohida saqlanadi) */
export function MyBirthDateField({ enabled }: { enabled: boolean }) {
  const { toast } = useToast();
  const q = useMyBirthDate(enabled);
  const save = useSaveMyBirthDate();
  const [value, setValue] = useState("");

  useEffect(() => {
    setValue(q.data?.birthDate || "");
  }, [q.data?.birthDate]);

  if (q.data && !q.data.hasEmployee) return null;

  const dirty = value !== (q.data?.birthDate || "");

  return (
    <div className="space-y-1.5 rounded-xl border border-pink-500/20 bg-pink-500/5 p-3">
      <Label htmlFor="profile-birth" className="flex items-center gap-1.5">
        <Cake className="h-4 w-4 text-pink-600" /> Tug‘ilgan kunim
      </Label>
      <div className="flex gap-2">
        <Input
          id="profile-birth"
          type="date"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          className="h-9 flex-1 rounded-lg"
          disabled={q.isLoading}
        />
        <Button
          type="button"
          size="sm"
          className="h-9 rounded-lg"
          disabled={!dirty || save.isPending}
          onClick={() =>
            save.mutate(value || null, {
              onSuccess: () => toast({ title: "Tug‘ilgan kun saqlandi" }),
              onError: (e: Error) => toast({ title: "Saqlanmadi", description: e.message, variant: "destructive" }),
            })
          }
        >
          {save.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Saqlash"}
        </Button>
      </div>
      <p className="text-[11px] text-muted-foreground">Shu kuni Telegram bot orqali tabrik olasiz.</p>
    </div>
  );
}
