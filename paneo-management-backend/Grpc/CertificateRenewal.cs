using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using Grpc.Core;

namespace paneo_management_backend.Grpc
{
    public static class CertificateRenewal
    {
        /// <summary>Public key of a PEM CSR (its subject and extensions are ignored); InvalidArgument otherwise.</summary>
        public static PublicKey LoadCsrPublicKey(string? csrPem)
        {
            if (string.IsNullOrWhiteSpace(csrPem) || csrPem.Length > 4096)
                throw new RpcException(new Status(StatusCode.InvalidArgument, "Invalid CSR"));
            try
            {
                return CertificateRequest.LoadSigningRequestPem(
                    csrPem, HashAlgorithmName.SHA256, CertificateRequestLoadOptions.Default).PublicKey;
            }
            catch (CryptographicException)
            {
                throw new RpcException(new Status(StatusCode.InvalidArgument, "Invalid CSR"));
            }
        }
    }
}
