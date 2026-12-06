async function request(method, path, body) {
    const isForm = body instanceof FormData;

    const res = await fetch(path, {
        method,
        credentials: "same-origin",
        headers: {
            "X-CSRF": "1",
            ...(body !== undefined && !isForm && { "Content-Type": "application/json" }),
        },
        body:
            body === undefined ? undefined
                : isForm ? body
                    : JSON.stringify(body),
    });

    if (res.status === 401) {
        window.location.href = "/login";
        throw new Error("Unauthorized");
    }

    if (!res.ok) {
        throw new Error((await res.text()) || `HTTP ${res.status}`);
    }

    if (res.status === 204) return null;
    // e.g. Ok(string) in ASP.NET is sent as text/plain
    const type = res.headers.get("content-type") ?? "";
    return type.includes("json") ? res.json() : res.text();
}

export const api = {
    get: (path) => request("GET", path),
    post: (path, body) => request("POST", path, body),
    put: (path, body) => request("PUT", path, body),
    patch: (path, body) => request("PATCH", path, body),
    del: (path) => request("DELETE", path),
}