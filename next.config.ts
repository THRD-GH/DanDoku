import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The same page from the same source. By default every build gets two random
  // numbers, which are in the main script and so in its name, and every visitor would
  // fetch the page again after each deploy. They tell a server which version is
  // asking, and there is no server here.
  generateBuildId: () => "dandoku",
  deploymentId: "dandoku",
};

export default nextConfig;
