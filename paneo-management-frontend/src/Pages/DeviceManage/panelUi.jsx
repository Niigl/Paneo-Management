// Bausteine der Verwaltungs-Reiter
export function PanelHeader({ title, subtitle, children }) {
    return (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-fg/10 px-4 py-3">
            <div className="min-w-0">
                <h2 className="text-sm font-semibold">{title}</h2>
                <p className="truncate text-xs text-muted">{subtitle}</p>
            </div>
            <div className="flex items-center gap-2">{children}</div>
        </div>
    );
}

export function PrimaryButton(props) {
    return (
        <button
            type="button"
            className="cursor-pointer rounded-button bg-primary px-3 py-2 text-sm font-medium text-primary-fg transition-opacity hover:opacity-90 disabled:cursor-default disabled:opacity-40"
            {...props}
        />
    );
}

export function SecondaryButton(props) {
    return (
        <button
            type="button"
            className="cursor-pointer rounded-button border border-fg/10 px-3 py-2 text-sm font-medium transition-colors hover:bg-fg/[0.05] disabled:cursor-default disabled:opacity-60"
            {...props}
        />
    );
}
