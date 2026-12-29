// Admin switch for the self-registration on the login page.
import { useEffect, useState } from "react";
import { authService } from "../../Services/authService";
import { errorMessage } from "../../utils/account";

export default function RegistrationCard() {
    const [enabled, setEnabled] = useState(null); // null = loading
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);

    useEffect(() => {
        authService.registration()
            .then((r) => setEnabled(r.enabled))
            .catch((e) => setError(errorMessage(e)));
    }, []);

    async function toggle() {
        setBusy(true);
        setError(null);
        try {
            await authService.setRegistration(!enabled);
            setEnabled(!enabled);
        } catch (e) {
            setError(errorMessage(e));
        } finally {
            setBusy(false);
        }
    }

    return (
        <div className="mb-6 flex items-center gap-4 rounded-card border border-fg/10 bg-bg p-5">
            <div className="min-w-0 flex-1">
                <h2 className="font-semibold tracking-tight">Registrierung</h2>
                <p className="text-sm text-muted">
                    {enabled === false
                        ? "Deaktiviert – lokale Benutzer werden nur noch unter „Benutzer“ angelegt."
                        : "Auf der Anmeldeseite kann sich jeder selbst ein lokales Konto anlegen."}
                </p>
                {error && <p role="alert" className="mt-1 text-sm text-danger">{error}</p>}
            </div>
            <button
                type="button"
                role="switch"
                aria-checked={enabled === true}
                aria-label="Registrierung erlauben"
                onClick={toggle}
                disabled={busy || enabled === null}
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full transition-colors disabled:opacity-60 ${enabled ? "bg-accent" : "bg-fg/15"}`}
            >
                <span className={`absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-bg transition-transform ${enabled ? "translate-x-5" : ""}`} />
            </button>
        </div>
    );
}
