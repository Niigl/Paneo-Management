// Shared by registration, user management and profile.

// Mirrors the Identity password options of the backend (Program.cs).
export const PASSWORD_HINT = "Mindestens 12 Zeichen mit Groß- und Kleinbuchstaben, Ziffer und Sonderzeichen.";

// The API answers errors with { message }, api.request puts that JSON text into e.message.
export function errorMessage(e) {
    try {
        return JSON.parse(e.message).message ?? e.message;
    } catch {
        return e.message;
    }
}
