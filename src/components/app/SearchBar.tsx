import { Search, X } from "lucide-react";
import { useDeferredValue } from "react";
import { Input } from "@/components/ui/input";

/** Keeps typing instant: filtering large libraries uses the deferred query in the background. */
export function useSearchQuery(query: string) { return useDeferredValue(query); }

export function SearchBar({ value, onChange, placeholder = "Search by name, place, type (jpg, video), folder, camera or year…", className = "" }: { value: string; onChange: (v: string) => void; placeholder?: string; className?: string }) {
  return (
    <div className={`relative ${className}`}>
      <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input type="search" aria-label="Search files" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className="glass pl-9 pr-9" />
      {value && <button type="button" aria-label="Clear search" onClick={() => onChange("")} className="absolute right-2 top-1/2 grid size-6 -translate-y-1/2 place-items-center rounded text-muted-foreground hover:text-foreground"><X className="size-4" /></button>}
    </div>
  );
}
