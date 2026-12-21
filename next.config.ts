// import type { NextConfig } from "next";

// const nextConfig: NextConfig = {
//   images: {
//     unoptimized: true,
//     remotePatterns: [
//       { protocol: "https", hostname: "sivpzxvptzmyvuwtpucc.supabase.co" },
//       // { protocol: "https", hostname: "avatars.githubusercontent.com" },
//       // { protocol: "https", hostname: "media.valorant-api.com" },
//       // { protocol: "https", hostname: "pbs.twimg.com"}
//     ],
//   },
// };

// export default nextConfig;




// ------------------------------------------------------


import type { NextConfig } from "next";

const supabaseHost = (() => {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!supabaseUrl) return "sivpzxvptzmyvuwtpucc.supabase.co";
  try {
    return new URL(supabaseUrl).host;
  } catch {
    return "sivpzxvptzmyvuwtpucc.supabase.co";
  }
})();

// Minimal safe policy enforced immediately (cannot break AdSense, Maps, embeds, or inline hydration).
const enforcedCsp = [
  "base-uri 'self'",
  "object-src 'none'",
  "frame-ancestors 'self'",
].join("; ");

// Temporary Report-Only policy covering all resource origins observed in the codebase.
// Keep in Report-Only until AdSense, Maps, X/Instagram embeds, and affiliate article HTML are
// verified violation-free in production (or migrated to nonce + 'strict-dynamic').
const reportOnlyCsp = [
  "default-src 'self'",
  [
    "script-src 'self' 'unsafe-inline'",
    "https://pagead2.googlesyndication.com",
    "https://tpc.googlesyndication.com",
    "https://*.googlesyndication.com",
    "https://*.doubleclick.net",
    "https://*.googleadservices.com",
    "https://*.adtrafficquality.google",
    "https://fundingchoicesmessages.google.com",
    "https://www.googletagmanager.com",
    "https://www.google-analytics.com",
    "https://maps.googleapis.com",
    "https://maps.gstatic.com",
    "https://platform.twitter.com",
    "https://www.instagram.com",
    "https://cdn.jsdelivr.net",
  ].join(" "),
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://platform.twitter.com https://www.instagram.com",
  // https: is required for AdSense creatives and admin-inserted affiliate HTML banners/pixels (e.g., AccessTrade).
  "img-src 'self' data: blob: https:",
  "font-src 'self' data: https://fonts.gstatic.com",
  [
    "connect-src 'self'",
    `https://${supabaseHost}`,
    `wss://${supabaseHost}`,
    "https://www.google-analytics.com",
    "https://*.google-analytics.com",
    "https://analytics.google.com",
    "https://*.analytics.google.com",
    "https://www.googletagmanager.com",
    "https://maps.googleapis.com",
    "https://*.googleapis.com",
    "https://api.emailjs.com",
    "https://pagead2.googlesyndication.com",
    "https://*.googlesyndication.com",
    "https://*.doubleclick.net",
    "https://*.googleadservices.com",
    "https://*.adtrafficquality.google",
    "https://fundingchoicesmessages.google.com",
    "https://platform.twitter.com",
    "https://syndication.twitter.com",
    "https://cdn.syndication.twimg.com",
    "https://www.instagram.com",
  ].join(" "),
  [
    "frame-src 'self'",
    "https://googleads.g.doubleclick.net",
    "https://*.doubleclick.net",
    "https://tpc.googlesyndication.com",
    "https://*.googlesyndication.com",
    "https://www.google.com",
    "https://fundingchoicesmessages.google.com",
    "https://*.adtrafficquality.google",
    "https://platform.twitter.com",
    "https://syndication.twitter.com",
    "https://www.instagram.com",
  ].join(" "),
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");

const securityHeaders = [
  {
    key: "X-Content-Type-Options",
    value: "nosniff",
  },
  {
    key: "X-Frame-Options",
    value: "SAMEORIGIN",
  },
  {
    key: "Referrer-Policy",
    value: "strict-origin-when-cross-origin",
  },
  {
    key: "Content-Security-Policy",
    value: enforcedCsp,
  },
  {
    key: "Content-Security-Policy-Report-Only",
    value: reportOnlyCsp,
  },
];

const nextConfig: NextConfig = {
  images: {
    unoptimized: true,
    remotePatterns: [
      {
        protocol: "https",
        hostname: "sivpzxvptzmyvuwtpucc.supabase.co",
      },
    ],
  },

  async rewrites() {
    return {
      beforeFiles: [
        {
          source: "/:path((?!api(?:/|$)|_next(?:/|$)|en(?:/|$)|jp(?:/|$)|robots\\.txt$|sitemap\\.xml$|favicon\\.ico$|ads\\.txt$|blog$).+)",
          destination: "/en/:path",
        },
      ],
    };
  },

  async headers() {
    return [
      {
        source: "/:path*",
        headers: securityHeaders,
      },
    ];
  },
};

export default nextConfig;
