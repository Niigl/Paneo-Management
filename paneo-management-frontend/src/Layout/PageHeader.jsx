// src/Layout/PageHeader.jsx
// Title row at the top of every page; `eyebrow` above the title, `actions` on the right.
export default function PageHeader({ title, description, actions, eyebrow }) {
    return (
        <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div className="min-w-0">
                {eyebrow && (
                    <p className="mb-2 text-xs font-medium uppercase tracking-wider text-muted">{eyebrow}</p>
                )}
                <h1 className="m-0 text-3xl font-semibold tracking-tight text-fg">{title}</h1>
                {description && <p className="mt-2 text-sm text-muted">{description}</p>}
            </div>
            {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
        </div>
    );
}
