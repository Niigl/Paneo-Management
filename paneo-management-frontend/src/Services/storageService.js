import { api } from "../API/Api"

// S3 keys may contain "/" (folders). Encode each segment on its own so the
// slashes reach the backend's catch-all route ({**key}) unescaped.
const keyPath = (key) => key.split("/").map(encodeURIComponent).join("/")

function asForm(file) {
    const form = new FormData()
    form.append("file", file) // name must match the IFormFile parameter
    return form
}

export const storageService = {
    // [{ key, size, lastModified }]
    collectFiles: () => api.get("/api/v1/Storage/collectFiles"),
    // -> { key, originalName, size }
    uploadFile: (file) => api.post("/api/v1/Storage/upload", asForm(file)),
    // -> { key } (the new one); folder and extension stay
    renameFile: (key, newName) => api.post(`/api/v1/Storage/rename/${keyPath(key)}`, { newName }),
    deleteFile: (key) => api.del(`/api/v1/Storage/delete/${keyPath(key)}`),
    // -> { key, size }
    reupload: (key, file) => api.put(`/api/v1/Storage/update/${keyPath(key)}`, asForm(file)),
    // URL for <img>/<video>/<audio src>; the browser sends the session cookie itself
    viewUrl: (key) => `/api/v1/Storage/view/${keyPath(key)}`

}
