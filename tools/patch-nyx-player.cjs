"use strict";

const { readFileSync, writeFileSync } = require("node:fs");

const bundle = require.resolve("nyx-player").replace(/\.umd\.cjs$/, ".js");
const original = readFileSync(bundle, "utf8");

function isLocalPlaylist(url) {
  return /^\/(?![\/\\])[^?#]+\.json$/.test(url);
}

async function fetchLocalPlaylist(url) {
  const response = await fetch(url, { mode: "same-origin" });
  if (!response.ok) throw new Error(`Playlist request failed: HTTP ${response.status} (${url})`);
  return response.json();
}

// ShokaX bundles Nyx's ESM distribution, so patch that entry at install time.
const marker = "async function fetchLocalPlaylist(";
if (original.includes(marker)) process.exit(0);

const parser = "parserURL(){";
const loader = "async fetchPlaylist(){";
const cached = "i.playlists.length===0&&";
for (const anchor of [parser, loader, cached]) {
  if (original.split(anchor).length !== 2) {
    throw new Error(`Nyx Player bundle changed. Update the local playlist patch for ${anchor}`);
  }
}

const patched = original
  .replace(parser, parser + "if(isLocalPlaylist(this.url))return;")
  .replace(loader, loader + "if(isLocalPlaylist(this.url)){this.playlist=await fetchLocalPlaylist(this.url);return;}")
  // A tab may have persisted the previous NetEase playlist in sessionStorage.
  .replace(cached, "(r.playlistURLs.length!==i.playlists.length||r.playlistURLs.some((entry,index)=>entry.url!==i.playlists[index].url))&&i.$reset()," + cached);

writeFileSync(bundle, `${isLocalPlaylist}\n${fetchLocalPlaylist}\n${patched}`);
