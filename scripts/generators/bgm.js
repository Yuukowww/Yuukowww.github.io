"use strict";

const { createHash } = require("node:crypto");

const assetExtensions = { url: ".mp3", pic: ".jpg", lrc: ".lrc" };
const pngSignature = Buffer.from("89504e470d0a1a0a", "hex");

hexo.extend.generator.register("bgm", async function (locals) {
  const tracks = locals.data.bgm;
  if (tracks == null) return [];
  if (!Array.isArray(tracks) || tracks.length === 0) {
    throw new Error("bgm.yml 必须包含至少一首歌");
  }

  const assets = new Map();
  const playlist = tracks.map((track, index) => {
    if (typeof track?.name !== "string" || !track.name.trim() ||
        typeof track.artist !== "string") {
      throw new Error(`bgm.yml 第 ${index + 1} 首歌需要 name 和 artist`);
    }

    const song = { name: track.name, artist: track.artist };
    for (const [field, extension] of Object.entries(assetExtensions)) {
      const source = track[field];
      if (field === "lrc" && (source == null || source === "")) continue;
      const url = typeof source === "string" && URL.canParse(source) ? new URL(source) : null;
      if (url?.origin !== "https://files.yuuko.site" ||
          !url.pathname.startsWith("/music/") || !url.pathname.endsWith(extension)) {
        throw new Error(`bgm.yml 第 ${index + 1} 首歌的 ${field} 必须是 R2 /music/ 下的 ${extension} 地址`);
      }

      if (!assets.has(url.href)) assets.set(url.href, { url, field, extension });
      song[field] = assets.get(url.href);
    }
    return song;
  });

  const routes = [];
  for (const asset of assets.values()) {
    const { url, field, extension } = asset;
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(30_000) });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      let data = Buffer.from(await response.arrayBuffer());
      if (data.length === 0) throw new Error("文件为空");

      if (field === "lrc") {
        // Nyx expects each non-empty line to start with an LRC timestamp.
        const lines = data.toString("utf8").split(/\r?\n/)
          .map(line => line.trim())
          .filter(line => /^\[\d{2}:\d{2}(?:\.\d{2,3})?\]/.test(line));
        if (lines.length === 0) throw new Error("找不到带时间戳的歌词");
        data = Buffer.from(lines.join("\n") + "\n");
      }
      const suffix = field === "pic" && data.subarray(0, 8).equals(pngSignature) ? ".png" : extension;
      const key = createHash("sha256").update(data).digest("hex");
      const path = `music/files/${key}${suffix}`;
      asset.path = this.config.root + path;
      routes.push({ path, data });
    } catch (error) {
      throw new Error(`下载背景音乐资源失败 ${url.href}`, { cause: error });
    }
  }
  const songs = playlist.map(({ name, artist, url, pic, lrc }) => ({
    name, artist, url: url.path, pic: pic.path, lrc: lrc?.path ?? ""
  }));
  routes.push({ path: "music/playlist.json", data: JSON.stringify(songs) });
  return routes;
});
