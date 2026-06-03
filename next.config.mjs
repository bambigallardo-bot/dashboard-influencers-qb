/** @type {import('next').NextConfig} */
const nextConfig = {
  // Permite mostrar miniaturas/avatares servidos por Instagram/CDNs.
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "**.cdninstagram.com" },
      { protocol: "https", hostname: "**.fbcdn.net" },
    ],
  },
};

export default nextConfig;
