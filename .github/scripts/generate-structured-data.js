#!/usr/bin/env node

const fs = require("node:fs");
const path = require("node:path");

const BUILD_ROOT = path.resolve(process.argv[2] || "build");
const SITE_URL = (process.env.SITE_URL || "https://ysas4331.pages.dev").replace(/\\/+$/, "");
const TOOLS_FILE = path.join(BUILD_ROOT, "assets", "tools.json");
const HOME_FILE = path.join(BUILD_ROOT, "index.html");

const APPLICATION_CATEGORIES = {
  converter: "UtilitiesApplication",
  developer: "DeveloperApplication",
  text: "UtilitiesApplication",
  media: "MultimediaApplication",
  design: "DesignApplication",
};

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

function addStructuredData(filePath, data) {
  if (!fs.existsSync(filePath)) {
    throw new Error(`HTML page not found: ${path.relative(BUILD_ROOT, filePath)}`);
  }

  let html = fs.readFileSync(filePath, "utf8");
  const script = [
    '<script type="application/ld+json" id="generated-structured-data">',
    JSON.stringify(data),
    "</script>",
  ].join("");

  html = html.replace(
    /<script\\b[^>]*id=["']generated-structured-data["'][^>]*>[\\s\\S]*?<\\/script>/gi,
    "",
  );

  if (!/<\\/head>/i.test(html)) {
    throw new Error(`Missing </head> in ${path.relative(BUILD_ROOT, filePath)}`);
  }

  html = html.replace(/<\\/head>/i, `${script}\\n</head>`);
  fs.writeFileSync(filePath, html, "utf8");
}

if (!fs.existsSync(BUILD_ROOT)) {
  throw new Error(`Build directory not found: ${BUILD_ROOT}`);
}

const { tools } = readJson(TOOLS_FILE);

addStructuredData(HOME_FILE, {
  "@context": "https://schema.org",
  "@type": "WebSite",
  "@id": `${SITE_URL}/#website`,
  name: "UsefulTools",
  url: `${SITE_URL}/`,
  inLanguage: "ja",
});

let generated = 0;

for (const [slug, tool] of Object.entries(tools || {})) {
  if (!tool || !tool.title || !tool.description || !tool.url) {
    throw new Error(`Incomplete tool metadata: ${slug}`);
  }

  if (!tool.url.startsWith("/") || tool.url.startsWith("//")) {
    throw new Error(`Tool URL must be a site-relative path: ${slug}`);
  }

  const relativePath = decodeURIComponent(tool.url.replace(/^\\/+|\\/+$/g, ""));
  const pagePath = path.resolve(BUILD_ROOT, relativePath, "index.html");

  if (!pagePath.startsWith(BUILD_ROOT + path.sep)) {
    throw new Error(`Tool URL escapes build directory: ${slug}`);
  }

  const applicationCategory = (tool.genres || [])
    .map((genre) => APPLICATION_CATEGORIES[genre])
    .find(Boolean) || "UtilitiesApplication";

  addStructuredData(pagePath, {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: tool.title,
    description: tool.description,
    url: new URL(tool.url, `${SITE_URL}/`).href,
    applicationCategory,
    operatingSystem: "Any",
    isAccessibleForFree: true,
    offers: {
      "@type": "Offer",
      price: "0",
      priceCurrency: "JPY",
    },
  });

  generated++;
}

console.log(`Generated JSON-LD for the homepage and ${generated} tool pages.`);
