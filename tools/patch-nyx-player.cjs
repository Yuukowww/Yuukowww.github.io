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
let patched = original;

function replaceOnce(anchor, replacement) {
  if (patched.split(anchor).length !== 2) {
    throw new Error(`Nyx Player bundle changed. Update the local playlist patch for ${anchor}`);
  }
  patched = patched.replace(anchor, () => replacement);
}

if (!original.includes(marker)) {
  const parser = "parserURL(){";
  const loader = "async fetchPlaylist(){";
  const cached = "i.playlists.length===0&&";
  replaceOnce(parser, parser + "if(isLocalPlaylist(this.url))return;");
  replaceOnce(loader, loader + "if(isLocalPlaylist(this.url)){this.playlist=await fetchLocalPlaylist(this.url);return;}");
  // A tab may have persisted the previous NetEase playlist in sessionStorage.
  replaceOnce(cached, "(r.playlistURLs.length!==i.playlists.length||r.playlistURLs.some((entry,index)=>entry.url!==i.playlists[index].url))&&i.$reset()," + cached);
  patched = `${isLocalPlaylist}\n${fetchLocalPlaylist}\n${patched}`;
}

const cleared = "if(!url||!song){n.value=[];return}";
if (!patched.includes(cleared)) {
  // Clear lyrics when switching to a lyricless song and ignore stale responses.
  replaceOnce(
    "Ii(async()=>{let e=i.value;if(e&&r.currentSong){if(a.has(r.currentSong)){var o;t.value=0,n.value=(o=a.get(r.currentSong))?.lyrics??[];return}let i=new Pl(e);await i.fetchLyric(),i.parseLyric(),n.value=i.lyrics,a.set(r.currentSong,i)}})",
    `Ii(async()=>{
      const url=i.value,song=r.currentSong;
      ${cleared}
      if(a.has(song)){t.value=0;n.value=a.get(song).lyrics;return}
      const lyric=new Pl(url);
      await lyric.fetchLyric();
      if(r.currentSong!==song)return;
      lyric.parseLyric();
      n.value=lyric.lyrics;
      a.set(song,lyric);
    })`
  );
}

if (patched !== original) writeFileSync(bundle, patched);
