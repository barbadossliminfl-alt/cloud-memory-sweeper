import { useEffect, useState } from "react";
import { Check, Moon, Sun } from "lucide-react";

import {
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

/** Light/dark switch; the choice is saved on this PC (dark is the default). */
export function useTheme() {
  const [dark, setDark] = useState(true);

  useEffect(() => {
    setDark(document.documentElement.classList.contains("dark"));
  }, []);

  const choose = (next: boolean) => {
    setDark(next);
    document.documentElement.classList.toggle("dark", next);
    try {
      localStorage.setItem("cb-theme", next ? "dark" : "light");
    } catch {
      /* storage unavailable */
    }
  };

  return { dark, choose };
}

/** Appearance options shown inside the Settings menu. */
export function ThemeMenuItems() {
  const { dark, choose } = useTheme();
  return (
    <>
      <DropdownMenuSeparator />
      <DropdownMenuLabel className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        Appearance
      </DropdownMenuLabel>
      <DropdownMenuItem onClick={() => choose(true)} className={cn(!dark && "text-muted-foreground")}>
        <Moon className="size-4" /> Dark mode
        {dark && <Check className="ml-auto size-4 text-primary" />}
      </DropdownMenuItem>
      <DropdownMenuItem onClick={() => choose(false)} className={cn(dark && "text-muted-foreground")}>
        <Sun className="size-4" /> Light mode
        {!dark && <Check className="ml-auto size-4 text-primary" />}
      </DropdownMenuItem>
    </>
  );
}
