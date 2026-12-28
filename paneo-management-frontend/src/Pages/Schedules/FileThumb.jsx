// src/Pages/Schedules/FileThumb.jsx
// Kleines Vorschaubild bzw. Typ-Badge für einen S3-Key.
import { useState } from "react";
import { storageService } from "../../Services/storageService";
import { extension, fileKind } from "../FileExplorer/fileUtils";

const KIND_STYLE = {
    image: "bg-accent/15 text-accent",
    video: "bg-danger/15 text-danger",
    audio: "bg-success/15 text-success",
    pdf: "bg-warning/15 text-warning",
};

export function FileThumb({ fileKey, size = "h-10 w-10", missing }) {
    const [failed, setFailed] = useState(false);
    const kind = fileKind(fileKey);

    if (!missing && kind === "image" && !failed) {
        return (
            <img
                src={storageService.viewUrl(fileKey)}
                alt=""
                loading="lazy"
                draggable={false}
                onError={() => setFailed(true)}
                className={`${size} shrink-0 rounded-button bg-surface object-cover`}
            />
        );
    }
    return (
        <span className={`${size} grid shrink-0 place-items-center rounded-button text-[10px] font-semibold ${missing ? "bg-warning/15 text-warning" : KIND_STYLE[kind] ?? "bg-surface text-muted"}`}>
            {missing ? "?" : extension(fileKey).slice(0, 4) || "FILE"}
        </span>
    );
}

export default FileThumb;
