// Labelled input for the account forms (create user, set/change password).
export default function Field({ label, hint, ...props }) {
    return (
        <label className="block space-y-1.5 text-sm font-medium text-fg">
            <span>{label}</span>
            <input
                required
                {...props}
                className="w-full rounded-button border border-fg/10 bg-bg px-3 py-2.5 text-sm font-normal text-fg outline-none transition focus:border-accent focus:ring-4 focus:ring-accent/15"
            />
            {hint && <span className="block text-xs font-normal text-muted">{hint}</span>}
        </label>
    );
}
