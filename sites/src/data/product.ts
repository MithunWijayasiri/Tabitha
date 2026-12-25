export const repo = "https://github.com/MithunWijayasiri/Tabitha";

// The newest published GitHub release, not the version in package.json: the
// download links 404 until a release with these files exists.
export const version = "0.1.0";

const asset = (file: string) => `${repo}/releases/download/v${version}/${file}`;

export const downloads = {
  chromium: asset(`tabitha-chrome-v${version}.zip`),
  firefox: asset(`tabitha-firefox-v${version}.xpi`),
};
