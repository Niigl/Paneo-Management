// Helpers for the file explorer: S3 has no real folders, a "folder" is a key prefix ending in "/".

// Builds the entries directly inside `prefix` ("" = root, otherwise "a/b/").
// Returns folders (with file count and total size) and files, each with a display name.
export function listFolder(files, prefix) {
    const folders = new Map();
    const items = [];

    for (const f of files) {
        if (!f.key.startsWith(prefix)) continue;
        const rest = f.key.slice(prefix.length);
        if (!rest) continue;

        const slash = rest.indexOf("/");
        if (slash === -1) {
            items.push({ ...f, name: rest });
            continue;
        }

        const name = rest.slice(0, slash);
        const folder = folders.get(name) ?? { name, path: `${prefix}${name}/`, count: 0, size: 0, lastModified: null };
        // "a/" itself is a folder marker object, not a file
        if (rest.length > slash + 1) {
            folder.count += 1;
            folder.size += f.size;
        }
        if (!folder.lastModified || new Date(f.lastModified) > new Date(folder.lastModified)) {
            folder.lastModified = f.lastModified;
        }
        folders.set(name, folder);
    }

    return { folders: [...folders.values()], files: items };
}

export function formatSize(bytes) {
    if (bytes == null) return "–";
    const units = ["B", "KB", "MB", "GB", "TB"];
    let i = 0;
    let n = bytes;
    while (n >= 1024 && i < units.length - 1) {
        n /= 1024;
        i += 1;
    }
    return `${n.toLocaleString("de-DE", { maximumFractionDigits: i === 0 ? 0 : 1 })} ${units[i]}`;
}

export function formatDate(value) {
    if (!value) return "–";
    return new Date(value).toLocaleString("de-DE", { dateStyle: "medium", timeStyle: "short" });
}

const KINDS = {
    image: ["png", "jpg", "jpeg", "gif", "svg", "webp", "bmp", "ico"],
    video: ["mp4", "mov", "avi", "mkv", "webm"],
    audio: ["mp3", "wav", "ogg", "flac", "m4a"],
    archive: ["zip", "rar", "7z", "tar", "gz"],
    pdf: ["pdf"],
    sheet: ["xls", "xlsx", "csv", "ods"],
    doc: ["doc", "docx", "odt", "txt", "md", "rtf"],
    code: ["js", "jsx", "ts", "tsx", "json", "xml", "html", "css", "cs", "py", "sh", "yml", "yaml"],
};

// "image" | "video" | ... | "file"
export function fileKind(name) {
    const ext = name.includes(".") ? name.split(".").pop().toLowerCase() : "";
    return Object.keys(KINDS).find((k) => KINDS[k].includes(ext)) ?? "file";
}

export function extension(name) {
    return name.includes(".") ? name.split(".").pop().toUpperCase() : "";
}

// Files the explorer can show in FilePreview
export function canPreview(name) {
    return ["image", "video", "audio", "pdf"].includes(fileKind(name));
}
