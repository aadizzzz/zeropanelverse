"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { ChevronDown } from "lucide-react";
import { NavLinks } from "@/components/NavLinks";

export function MobileNavMenu({ logoutSlot }: { logoutSlot?: React.ReactNode }) {
  const pathname = usePathname();
  const detailsRef = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    if (detailsRef.current) {
      detailsRef.current.open = false;
    }
  }, [pathname]);

  return (
    <details ref={detailsRef} className="group border-t border-line lg:hidden">
      <summary className="mono flex cursor-pointer list-none items-center justify-between bg-black/20 px-4 py-2.5 text-[10px] text-dim hover:text-paper">
        <span>Navigation Menu</span>
        <ChevronDown
          size={13}
          className="text-mute transition-transform group-open:rotate-180"
          aria-hidden="true"
        />
      </summary>
      <div
        className="px-4 pb-3"
        onClick={(e) => {
          if ((e.target as HTMLElement).closest("a") && detailsRef.current) {
            detailsRef.current.open = false;
          }
        }}
      >
        <NavLinks vertical />
        {logoutSlot}
      </div>
    </details>
  );
}
