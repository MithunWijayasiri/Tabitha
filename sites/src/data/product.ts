export const repo = "https://github.com/MithunWijayasiri/Tabitha";
export const author = {
  name: "Mithun Wijayasiri",
  url: "https://github.com/MithunWijayasiri",
};

// Read at build time, so the links follow GitHub releases without an edit here.
// "latest" skips pre-releases. The token avoids CI's shared anonymous rate limit.
const token = process.env.GITHUB_TOKEN;
const response = await fetch(
  "https://api.github.com/repos/MithunWijayasiri/Tabitha/releases/latest",
  { headers: token ? { authorization: `Bearer ${token}` } : {} },
);

if (!response.ok) throw new Error(`Latest release: HTTP ${response.status}`);

const { assets } = (await response.json()) as {
  assets: { browser_download_url: string }[];
};

const asset = (file: RegExp) => {
  const found = assets.find((a) => file.test(a.browser_download_url));
  if (!found) throw new Error(`Latest release has no file matching ${file}`);

  return found.browser_download_url;
};

export const downloads = {
  chromium: asset(/tabitha-chrome-[^/]*\.zip$/),
  firefox: asset(/tabitha-firefox-[^/]*\.xpi$/),
};
