// Dialogs of the user management: create a local user, set the password of a local user.
import { useState } from "react";
import Field from "../../Components/Field";
import { Banner, Dialog } from "../../Components/AdminUi";
import { userManagementService } from "../../Services/userManagementService";
import { errorMessage, PASSWORD_HINT } from "../../utils/account";

export function CreateUserDialog({ roles, onClose, onDone }) {
    const [values, setValues] = useState({ fullName: "", email: "", password: "", role: "User" });
    const set = (key) => (e) => setValues((v) => ({ ...v, [key]: e.target.value }));

    return (
        <FormDialog
            title="Benutzer anlegen"
            submitLabel="Anlegen"
            onClose={onClose}
            onSubmit={async () => {
                await userManagementService.createUser(values);
                onDone(`${values.email} wurde angelegt.`);
            }}
        >
            <Field label="Name" value={values.fullName} onChange={set("fullName")} autoFocus />
            <Field label="Email" type="email" autoComplete="off" value={values.email} onChange={set("email")} />
            <Field label="Passwort" type="password" autoComplete="new-password" hint={PASSWORD_HINT} value={values.password} onChange={set("password")} />
            <label className="block space-y-1.5 text-sm font-medium">
                <span>Rolle</span>
                <select
                    value={values.role}
                    onChange={set("role")}
                    className="w-full rounded-button border border-fg/10 bg-bg px-3 py-2.5 text-sm font-normal outline-none focus:border-accent focus:ring-4 focus:ring-accent/15"
                >
                    {roles.map((r) => (
                        <option key={r} value={r}>{r}</option>
                    ))}
                </select>
            </label>
        </FormDialog>
    );
}

export function SetPasswordDialog({ user, onClose, onDone }) {
    const [password, setPassword] = useState("");

    return (
        <FormDialog
            title={`Neues Passwort für ${user.fullName || user.email}`}
            submitLabel="Passwort setzen"
            onClose={onClose}
            onSubmit={async () => {
                await userManagementService.setPassword(user.id, password);
                onDone(`Passwort von ${user.email} wurde geändert.`);
            }}
        >
            <Field label="Neues Passwort" type="password" autoComplete="new-password" hint={PASSWORD_HINT} value={password} onChange={(e) => setPassword(e.target.value)} autoFocus />
        </FormDialog>
    );
}

function FormDialog({ title, submitLabel, onSubmit, onClose, children }) {
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);

    async function submit(e) {
        e.preventDefault();
        setBusy(true);
        setError(null);
        try {
            await onSubmit();
        } catch (err) {
            setError(errorMessage(err));
            setBusy(false);
        }
    }

    return (
        <Dialog title={title} onCancel={onClose}>
            <form onSubmit={submit} className="mt-4 space-y-4">
                {error && <Banner type="error">{error}</Banner>}
                {children}
                <div className="flex justify-end gap-2 pt-2">
                    <button type="button" onClick={onClose} className="cursor-pointer rounded-button border border-fg/10 px-4 py-2.5 text-sm text-muted hover:text-fg">
                        Abbrechen
                    </button>
                    <button type="submit" disabled={busy} className="cursor-pointer rounded-button bg-primary px-4 py-2.5 text-sm font-medium text-primary-fg hover:opacity-90 disabled:opacity-60">
                        {submitLabel}
                    </button>
                </div>
            </form>
        </Dialog>
    );
}
