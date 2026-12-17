"use strict";

const path = require("node:path");
const { pendingPosts } = require("./lib/pending.cjs");

hexo.extend.filter.register("after_init", function () {
  const pending = pendingPosts(this.base_dir);
  if (!pending.size) return;

  // Hexo 7 uses micromatch for the initial scan and chokidar for later changes.
  for (const file of pending) {
    this.source.ignore.push(file.replaceAll("\\", "/").replace(/[!*?()[\]{}+@|]/g, "\\$&"));
  }
  this.source.options.ignored.push(file => pending.has(file));

  // Preserve the visible label of links to pending posts, without a dead URL.
  const slugs = new Set([...pending].map(file =>
    path.relative(path.join(this.source_dir, "_posts"), file).split(path.sep).join("/").replace(/\.[^.]+$/, "")
  ));
  const tag = this.extend.tag;
  const postLink = tag.env.getExtension("post_link").fn;
  tag.unregister("post_link");
  tag.register("post_link", function (args) {
    if (!slugs.has(args[0]?.split("#")[0])) return postLink.call(this, args);
    const label = args.slice(1);
    if (["true", "false"].includes(label.at(-1))) label.pop();
    return (label.join(" ") || "未发布文章").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  });
});
