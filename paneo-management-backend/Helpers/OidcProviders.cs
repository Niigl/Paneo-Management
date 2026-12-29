using Microsoft.AspNetCore.Authentication;

namespace paneo_management_backend.Helpers
{
    /// <summary>
    /// Decides whether Keycloak / Entra are set up. Unconfigured providers are not registered at all:
    /// an OpenID Connect handler with empty values would make every request fail.
    /// </summary>
    public static class OidcProviders
    {
        public static bool IsKeyCloakConfigured(IConfiguration config)
        {
            var section = config.GetSection("KeyCloak");
            return IsUrl(section["Authority"]) && IsSet(section["BffClientId"]);
        }

        public static bool IsEntraConfigured(IConfiguration config)
        {
            var section = config.GetSection("AzureAd");
            return IsUrl(section["Instance"])
                   && IsSet(section["TenantId"])
                   && IsSet(section["BffClientId"] ?? section["ClientId"])
                   && IsSet(section["BffClientSecret"] ?? section["ClientSecret"]);
        }

        public static AuthenticationBuilder When(this AuthenticationBuilder builder, bool condition,
            Action<AuthenticationBuilder> add)
        {
            if (condition) add(builder);
            return builder;
        }

        // "<TenantID>" & co. are the placeholders from appsettings.json.
        private static bool IsSet(string? value) =>
            !string.IsNullOrWhiteSpace(value) && !value.Contains('<');

        private static bool IsUrl(string? value) =>
            IsSet(value) && Uri.TryCreate(value, UriKind.Absolute, out var uri) && uri.Scheme == Uri.UriSchemeHttps;
    }
}
