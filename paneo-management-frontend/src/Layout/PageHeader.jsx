// src/Layout/PageHeader.jsx
// Title row at the top of every page; `actions` is rendered on the right.
export default function PageHeader({ title, description, actions }) {
    return (
        <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
                <h1 className="m-0 text-3xl font-bold tracking-tight text-ink">{title}</h1>
                {description && <p className="mt-2 text-sm text-ink-muted">{description}</p>}
            </div>
            {actions}
        </div>
    );
}
