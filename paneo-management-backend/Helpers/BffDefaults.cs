namespace paneo_management_backend.Helpers
{
    // Names shared by Program.cs and the BFF controller.
    public static class BffDefaults
    {
        public const string CookieScheme = "Cookies";
        public const string CookieName = "__Host-bff";

        public const string KeyCloakScheme = "KeyCloakBff";
        public const string EntraScheme = "EntraBff";

        // Claim in the session cookie that remembers how the user logged in (keycloak | entra | local),
        // so logout knows which identity provider session to end.
        public const string ProviderClaim = "bff_idp";

        public const string KeyCloak = "keycloak";
        public const string Entra = "entra";
        public const string Local = "local";
    }
}
