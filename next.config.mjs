/** @type {import('next').NextConfig} */
const nextConfig = {
  // Windows installations without symlink privileges use `next start`.
  // Linux / Docker retain the self-contained production bundle.
  output: process.platform === "win32" ? undefined : "standalone",
};

export default nextConfig;
