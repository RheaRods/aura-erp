import { useState } from "react";

/**
 * Manager or owner, while there is no login yet.
 * It is only a preview switch on the screen: nothing on the server depends on it, and every action is still
 * checked by Laravel. Remembered per browser so a demo does not reset on every reload.
 */
const KEY = "ocr.role";

export function useRole() {
    const [role, set] = useState(() => {
        try {
            return localStorage.getItem(KEY) === "owner" ? "owner" : "manager";
        }
        catch {
            return "manager";   // private browsing, or storage switched off
        }
    });

    const setRole = (next) => {
        set(next);
        try {
            localStorage.setItem(KEY, next);
        }
        catch {
            /* nothing to do: the switch still works for this session */
        }
    };

    return [role, setRole];
}