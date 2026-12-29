// src/Pages/Profile/Profile.jsx
// Own account; local users can change their password here at any time.
import { useEffect, useState } from "react";
import PageHeader from "../../Layout/PageHeader";
import Field from "../../Components/Field";
import { Banner } from "../../Components/AdminUi";
import { useUser } from "../../Auth/UserContext";
import { profileService } from "../../Services/profileService";
import { errorMessage, PASSWORD_HINT } from "../../utils/account";
import { useTranslation } from "react-i18next";

export default function Profile() {
    const user = useUser();
    const [profile, setProfile] = useState(null);

    useEffect(() => {
        // Only adds the email address; the page works without it.
        profileService.me().then(setProfile).catch(() => {});
    }, []);

    const facts = [
        { label: "Name", value: user?.name },
        { label: "Email", value: profile?.email },
        { label: "Anmeldung", value: user?.provider },
        { label: "Rollen", value: user?.roles?.join(", ") },
    ];

    const { i18n } = useTranslation();

    return (
        <section>
            <PageHeader title="Profil" description="Dein Konto." />

            <div className="grid items-start gap-4 lg:grid-cols-2">
                <dl className="space-y-3 rounded-card border border-fg/10 bg-bg p-6 text-sm">
                    {facts.map((f) => (
                        <div key={f.label}>
                            <dt className="text-xs text-muted">{f.label}</dt>
                            <dd className="mt-0.5 break-words">{f.value || "–"}</dd>
                        </div>
                    ))}
                </dl>

                {user?.provider === "local" ? (
                    <PasswordForm />
                ) : (
                    <p className="rounded-card border border-fg/10 bg-bg p-6 text-sm text-muted">
                        Dein Passwort wird beim Identity-Provider (Keycloak bzw. Microsoft) verwaltet und kann nur dort geändert werden.
                    </p>
                )}

                <div className="rounded-card border border-fg/10 bg-bg p-6 text-sm">
                    <p className="text-xs text-muted">Sprache</p>
                    <div className="mt-2 flex gap-2">
                        {[
                            { code: "de", label: "Deutsch" },
                            { code: "en", label: "English" },
                        ].map((lang) => (
                            <button
                                key={lang.code}
                                type="button"
                                onClick={() => i18n.changeLanguage(lang.code)}
                                aria-pressed={i18n.resolvedLanguage === lang.code}
                                className={`rounded-card border px-4 py-2 ${i18n.resolvedLanguage === lang.code
                                        ? "border-fg bg-fg text-bg"
                                        : "border-fg/10 hover:bg-fg/5"
                                    }`}
                            >
                                {lang.label}
                            </button>
                        ))}
                    </div>
                </div>

            </div>
        </section>
    );
}

const EMPTY = { current: "", next: "", confirm: "" };

function PasswordForm() {
    const [values, setValues] = useState(EMPTY);
    const [busy, setBusy] = useState(false);
    const [result, setResult] = useState(null); // { type, text }
    const { i18n } = useTranslation();

    const set = (key) => (e) => setValues((v) => ({ ...v, [key]: e.target.value }));

    async function onSubmit(e) {
        e.preventDefault();
        if (values.next !== values.confirm) {
            setResult({ type: "error", text: "Die neuen Passwörter stimmen nicht überein." });
            return;
        }
        setBusy(true);
        setResult(null);
        try {
            await profileService.changePassword(values.current, values.next);
            setValues(EMPTY);
            setResult({ type: "success", text: "Passwort wurde geändert." });
        } catch (err) {
            setResult({ type: "error", text: errorMessage(err) });
        } finally {
            setBusy(false);
        }
    }

    return (
        <form onSubmit={onSubmit} className="space-y-4 rounded-card border border-fg/10 bg-bg p-6">
            <h2 className="text-lg font-semibold tracking-tight">Passwort ändern</h2>
            {result && <Banner type={result.type}>{result.text}</Banner>}
            <Field label="Aktuelles Passwort" type="password" autoComplete="current-password" value={values.current} onChange={set("current")} />
            <Field label="Neues Passwort" type="password" autoComplete="new-password" hint={PASSWORD_HINT} value={values.next} onChange={set("next")} />
            <Field label="Neues Passwort wiederholen" type="password" autoComplete="new-password" value={values.confirm} onChange={set("confirm")} />
            <button
                type="submit"
                disabled={busy}
                className="cursor-pointer rounded-button bg-primary px-4 py-2.5 text-sm font-medium text-primary-fg transition-opacity hover:opacity-90 disabled:opacity-60"
            >
                {busy ? "Speichern…" : "Passwort speichern"}
            </button>
        </form>
    );
}
