import { useEffect, useState } from "react";
import { profileService } from "../../Services/profileService";
import PageHeader from "../../Layout/PageHeader";

export default function Dashboard() {
    const [profile, setProfile] = useState(null);
    const [error, setError] = useState(null);

    useEffect(() => {
        profileService.me().then(setProfile).catch((e) => setError(e.message));
    }, []);

    return (
        <section>
            <PageHeader
                title={profile?.fullName ? `Hallo, ${profile.fullName}` : "Dashboard"}
                description="Übersicht über dein Konto."
            />

            {error && (
                <p role="alert" className="rounded-lg bg-danger-bg px-3 py-2 text-sm text-danger">{error}</p>
            )}

            {!error && !profile && <p className="text-sm text-ink-muted">Loading...</p>}

            {profile && (
                <div className="rounded-2xl border border-line bg-surface p-6 shadow-sm">
                    <h2 className="m-0 text-base font-semibold text-ink">Mein Profil</h2>
                    <dl className="mt-4 grid gap-4 sm:grid-cols-2">
                        <Field label="Name" value={profile.fullName} />
                        <Field label="Email" value={profile.email} />
                        <Field label="Anmeldung über" value={profile.source} />
                        <Field label="User-ID" value={profile.userId} mono />
                        <div className="sm:col-span-2">
                            <dt className="text-xs uppercase tracking-wider text-ink-muted">Rollen</dt>
                            <dd className="mt-1 flex flex-wrap gap-2">
                                {profile.roles?.length
                                    ? profile.roles.map((r) => (
                                        <span key={r} className="rounded-full bg-primary-tint px-2.5 py-0.5 text-xs font-medium text-primary">
                                            {r}
                                        </span>
                                    ))
                                    : <span className="text-sm text-ink-faint">Keine</span>}
                            </dd>
                        </div>
                    </dl>
                </div>
            )}
        </section>
    );
}

function Field({ label, value, mono }) {
    return (
        <div className="min-w-0">
            <dt className="text-xs uppercase tracking-wider text-ink-muted">{label}</dt>
            <dd className={`mt-1 truncate text-sm text-ink ${mono ? "font-mono" : ""}`}>{value || "–"}</dd>
        </div>
    );
}
