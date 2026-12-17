"use strict";

const { join } = require("node:path");
const render = require("pug").compileFile(join(__dirname, "../../templates/song.pug"));

function renderSong(songs, id, root = "/") {
  if (!id || !songs || !Object.hasOwn(songs, id)) {
    throw new Error(`请在 source/_data/songs.yml 定义歌曲：${id || "缺少歌曲 ID"}`);
  }
  const song = songs[id];
  for (const field of ["title", "artist", "src", "cover"]) {
    if (typeof song?.[field] !== "string" || !song[field].trim()) {
      throw new Error(`歌曲 ${id} 缺少 ${field}`);
    }
  }
  function asset(field) {
    const value = song[field].trim();
    if (!/[\\\s]/.test(value)) {
      if (/^\/(?!\/).+/.test(value)) return root + value.slice(1);
      if (/^https:\/\//i.test(value) && URL.canParse(value)) return value;
    }
    throw new Error(`歌曲 ${id} 的 ${field} 必须使用站内绝对路径或 HTTPS 直链`);
  }
  return render({ title: song.title, artist: song.artist, src: asset("src"), cover: asset("cover") });
}

if (typeof hexo !== "undefined") {
  hexo.extend.tag.register("song", args =>
    renderSong(hexo.locals.get("data").songs, args.join(" "), hexo.config.root));
}

module.exports = { renderSong };
