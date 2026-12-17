"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const Hexo = require("hexo");

async function test() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "pending-"));
  const posts = path.join(root, "source/_posts");
  const config = path.join(root, "pending.yaml");
  async function scan(checkLink = false) {
    const site = new Hexo(root, { silent: true });
    await site.loadPlugin(require.resolve("../scripts/pending.js"));
    await site.init();
    if (checkLink) {
      const tag = site.extend.tag;
      assert.equal(await tag.render("{% post_link CS/草稿[1] 未完成 %}"), "未完成");
      await assert.rejects(tag.render("{% post_link unrelated %}"), /Post not found/);
    }
    const seen = [];
    site.source.on("processBefore", file => seen.push(file.path));
    await site.source.process();
    return seen.sort();
  }

  try {
    fs.mkdirSync(path.join(posts, "CS"), { recursive: true });
    fs.writeFileSync(path.join(posts, "CS/草稿[1].md"), "---\nbroken: [");
    fs.writeFileSync(path.join(posts, "CS/草稿1.md"), "published");
    fs.writeFileSync(config, 'pending:\n  - "CS/草稿[1].md"\n');
    assert.deepEqual(await scan(true), ["_posts/CS/草稿1.md"]);
    fs.writeFileSync(config, "pending:\n");
    assert.deepEqual(await scan(), ["_posts/CS/草稿1.md", "_posts/CS/草稿[1].md"]);
    for (const invalid of ["pending: draft.md", "pending: [missing.md]", "pending: [../post.md]", "pendng: []"]) {
      fs.writeFileSync(config, invalid);
      await assert.rejects(scan, /pending.yaml/);
    }
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

test().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
