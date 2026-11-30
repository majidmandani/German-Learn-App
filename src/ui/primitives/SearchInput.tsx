"use client";

import { useState } from "react";
import { Search, X } from "lucide-react";
import { cn } from "@/lib/cn";
import { Input } from "./Input";
import { IconButton } from "./IconButton";

export interface SearchInputProps {
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  placeholder?: string;
  label?: string;
  hint?: string;
  size?: "sm" | "md" | "lg";
  disabled?: boolean;
  autoFocus?: boolean;
  className?: string;
}

/**
 * Presentation-only search field: icon, clear button, Enter/Escape handling.
 * No searching happens here — the caller owns the query.
 */
export function SearchInput({
  value,
  defaultValue = "",
  onChange,
  placeholder = "Search",
  label,
  hint,
  size = "md",
  disabled,
  autoFocus,
  className,
}: SearchInputProps) {
  const [internal, setInternal] = useState(defaultValue);
  const current = value ?? internal;

  const update = (next: string) => {
    if (value === undefined) setInternal(next);
    onChange?.(next);
  };

  return (
    <div className={cn("relative", className)}>
      <Input
        type="search"
        role="searchbox"
        label={label}
        hint={hint}
        fieldSize={size}
        value={current}
        disabled={disabled}
        autoFocus={autoFocus}
        placeholder={placeholder}
        onChange={(e) => update(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape" && current) {
            e.preventDefault();
            update("");
          }
        }}
        iconLeft={<Search className="size-4" strokeWidth={1.9} />}
        className="[&_input]:appearance-none [&_input]:[-webkit-appearance:none]"
        trailing={
          current ? (
            <IconButton
              icon={<X className="size-4" strokeWidth={2} />}
              label="Clear search"
              size="sm"
              onClick={() => update("")}
            />
          ) : undefined
        }
      />
    </div>
  );
}
