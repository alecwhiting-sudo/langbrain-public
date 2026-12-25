import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Database drivers run as normal Node packages on the server.
  serverExternalPackages: ["pg", "@electric-sql/pglite"],
};

export default nextConfig;
