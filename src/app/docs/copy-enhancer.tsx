"use client";

import { useEffect } from "react";

// One delegated listener for every code block instead of a hydrated button each.
export function CopyEnhancer() {
    useEffect(() => {
        const onClick = (event: MouseEvent) => {
            const button = (event.target as HTMLElement).closest<HTMLButtonElement>("[data-copy]");
            if (!button) return;
            const code = button.closest("[data-code-block]")?.querySelector("pre code")?.textContent ?? "";
            navigator.clipboard.writeText(code).then(() => {
                button.textContent = "Copied";
                window.setTimeout(() => { button.textContent = "Copy"; }, 1500);
            }).catch(() => {});
        };
        document.addEventListener("click", onClick);
        return () => document.removeEventListener("click", onClick);
    }, []);

    return null;
}
