import { forwardRef, type ComponentProps } from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { LATIN_NAME_MESSAGE, isLatinPersonName } from "@/lib/latin-name";

/** Ism-familiya maydoni: kirill yoki boshqa yozuv kiritilsa — qizil ogohlantirish */
export const LatinNameInput = forwardRef<HTMLInputElement, ComponentProps<typeof Input>>(
  ({ className, value, ...props }, ref) => {
    const invalid = !isLatinPersonName(value);
    return (
      <>
        <Input
          ref={ref}
          value={value}
          aria-invalid={invalid || undefined}
          autoComplete="off"
          className={cn(invalid && "border-rose-500 focus-visible:ring-rose-500/30", className)}
          {...props}
        />
        {invalid ? <p className="text-[11px] font-medium text-rose-600">{LATIN_NAME_MESSAGE}</p> : null}
      </>
    );
  },
);
LatinNameInput.displayName = "LatinNameInput";
