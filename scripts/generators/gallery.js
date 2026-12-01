"use strict";

const { createHash } = require("node:crypto");
const { readFileSync, readdirSync } = require("node:fs");
const { join, extname, basename } = require("node:path");
const sharp = require("sharp");

hexo.extend.filter.register("before_generate", function () {
  hexo.theme.setView("picture-gallery.pug", readFileSync(join(__dirname, "../../templates/picture-gallery.pug"), "utf8"));
});

hexo.extend.generator.register("picture-gallery", async function () {
  const directory = join(hexo.source_dir, "picture");
  const entries = readdirSync(directory, { withFileTypes: true })
    .filter(entry => entry.isFile() && /\.(avif|gif|jpe?g|png|webp)$/i.test(entry.name))
    .sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true }));

  const thumbnails = new Map();
  const pictures = [];
  for (const entry of entries) {
    const variants = [];
    for (const width of [480, 960]) {
      const { data, info } = await sharp(join(directory, entry.name))
        .autoOrient()
        .resize({ width, height: width * 2, fit: "inside", withoutEnlargement: true })
        .webp({ quality: 78 })
        .toBuffer({ resolveWithObject: true });
      if (variants.some(variant => variant.width === info.width)) continue;
      const hash = createHash("sha256").update(data).digest("hex");
      const path = `gallery/thumbs/${hash}.webp`;
      thumbnails.set(path, { path, data });
      variants.push({ url: `/${path}`, width: info.width, height: info.height });
    }
    pictures.push({
      src: `/picture/${encodeURIComponent(entry.name)}`,
      title: basename(entry.name, extname(entry.name)),
      thumbnail: variants[0],
      variants
    });
  }

  return [...thumbnails.values(), {
    path: "gallery/index.html",
    layout: "picture-gallery",
    data: { title: "Gallery", cover: "picture/background.jpg", pictures, comments: false }
  }];
});

hexo.extend.filter.register("theme_inject", function (injects) {
  injects.head.raw("picture-gallery-style", `link(rel="stylesheet" href="${hexo.config.root}css/picture-gallery.css")`, {}, {}, 99);
});
