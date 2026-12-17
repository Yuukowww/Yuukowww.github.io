"use strict";

const fs = require("node:fs");
const path = require("node:path");
const yaml = require("js-yaml");

function pendingPosts(root) {
  const config = yaml.load(fs.readFileSync(path.join(root, "pending.yaml"), "utf8"));
  if (!config || Object.keys(config).length !== 1 || !Object.hasOwn(config, "pending") ||
      (config.pending !== null && !Array.isArray(config.pending))) {
    throw new Error("pending.yaml 必须使用 pending: 列表");
  }

  const posts = new Set();
  for (const entry of config.pending || []) {
    if (typeof entry !== "string" || !/\.(md|markdown|mkd|mkdn|mdwn|mdtxt|mdtext)$/i.test(entry) ||
        entry.includes("\\") || entry.split("/").some(part => !part || part === "." || part === "..")) {
      throw new Error(`pending.yaml 无效文章路径：${JSON.stringify(entry)}`);
    }
    // Check spelling even on case-insensitive macOS filesystems.
    let file = path.join(root, "source", "_posts");
    for (const part of entry.split("/")) {
      if (!fs.readdirSync(file).includes(part)) {
        throw new Error(`pending.yaml 找不到文章：${entry}`);
      }
      file = path.join(file, part);
    }
    if (!fs.statSync(file).isFile()) throw new Error(`pending.yaml 不是文件：${entry}`);
    posts.add(file);
  }
  return posts;
}

module.exports = { pendingPosts };
