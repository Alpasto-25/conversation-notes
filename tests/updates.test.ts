import { test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  buildInfoSchema,
  compareVersions,
  inspectRelease,
  isAllowedUpdateAssetUrl,
  isAllowedUpdateRedirectUrl,
  resolveReleaseDownload,
  RELEASES_URL,
  QUARK_DOWNLOAD_URL,
  QUARK_EXTRACTION_CODE,
  UPDATE_MARKER,
  type BuildInfo,
} from "../shared/updates";
import { readFile } from "node:fs/promises";
import { createReleaseChecker } from "../server/updates";
import { releaseChanges, shouldShowInstalledChanges } from '../shared/updates';
import { UpdateDownloads } from "../src/UpdateDownloads";

const current: BuildInfo = { schema: 1, platform: "windows", version: "1.1.0", buildId: "local-build-0001", builtAt: "2026-01-01T00:00:00.000Z" };
const android = { ...current, platform: "android" as const };
function fixture(options: { platform?: "windows" | "android"; version?: string; id?: string; at?: string } = {}) {
  const platform = options.platform ?? "windows", version = options.version ?? "1.1.0";
  const asset = platform === "windows" ? `ConversationNotes-Setup-${version}-x64.exe` : `conversation-notes-${version}.apk`;
  const remote = { ...current, platform, version, buildId: options.id ?? "remote-build-0002", builtAt: options.at ?? "2026-01-02T00:00:00.000Z", asset, sha256: "a".repeat(64) };
  return { tag_name: `v${version}`, html_url: RELEASES_URL.replace("latest", `tag/v${version}`), draft: false, prerelease: false,
    published_at: "2026-01-01T10:00:00Z", body: `Release\n<!-- ${UPDATE_MARKER}${JSON.stringify({ schema: 1, platforms: { [platform]: remote } })} -->`,
    assets: [{ name: asset, state: "uploaded", size: 100, digest: `sha256:${remote.sha256}`,
      browser_download_url: RELEASES_URL.replace("latest", `download/v${version}/${asset}`) }] };
}
test("same version with a newer internal build triggers an identifiable reminder", () => {
  const result = inspectRelease(fixture(), current);
  assert.equal(result.status, "available");
  assert.match(result.message, /同版本/);
  assert.equal(result.reminderId, "windows:1.1.0:remote-build-0002");
});
test('更新内容优先采用实际包内元信息，旧发布可读取用户变更列表', () => {
  const release = fixture();
  release.body = '# 对话手记\n\n## 本次更新\n\n- **改善阅读**，支持[分享](https://example.com)。\n- 修复导入。\n\n## 下载\n\n- 不是更新内容。\n\n' + release.body;
  assert.deepEqual(inspectRelease(release, current).changes, ['改善阅读，支持分享。', '修复导入。']);
  release.body = release.body.replace('"builtAt":', '"changes":["包内的实际更新。"],"builtAt":');
  assert.deepEqual(inspectRelease(release, current).changes, ['包内的实际更新。']);
  assert.deepEqual(releaseChanges('## 本次更新\n- 最后一项。'), ['最后一项。']);
  assert.deepEqual(releaseChanges('无更新列表'), []);
});
test('更新内容限制长度和数量，文本不会被当作网页执行', () => {
  assert.deepEqual(releaseChanges('## 本次更新\n- <script>文本</script>\n<!-- hidden -->'), ['<script>文本</script>']);
  assert.equal(releaseChanges('## 本次更新\n' + Array.from({length:20}, () => '- ' + '长'.repeat(300)).join('\n')).length, 8);
  const release = fixture();
  release.body = release.body.replace('"builtAt":', '"changes":["' + '长'.repeat(181) + '"],"builtAt":');
  assert.equal(inspectRelease(release, current).status, 'unknown');
});
test('安装更新的说明仅向使用过应用且未看过本构建的用户显示', () => {
  const build = { ...current, changes: ['改善阅读。'] };
  assert.equal(shouldShowInstalledChanges(build, null, false), false);
  assert.equal(shouldShowInstalledChanges(build, null, true), true);
  assert.equal(shouldShowInstalledChanges(build, current.buildId, true), false);
  assert.equal(shouldShowInstalledChanges(build, 'older-build', true), true);
  assert.equal(shouldShowInstalledChanges(current, null, true), false);
});
test("1.1.1 patch publication updates 1.1.0 on each platform but never suggests updating itself", () => {
  for (const platform of ["windows", "android"] as const) {
    const release = fixture({ platform, version: "1.1.1" });
    const previous = { ...current, platform };
    const result = inspectRelease(release, previous);
    assert.equal(result.status, "available");
    assert.equal(result.version, "1.1.1");
    assert.equal(result.reminderId, `${platform}:1.1.1:remote-build-0002`);
    assert.equal(inspectRelease(release, { ...previous, version: "1.1.1", buildId: "remote-build-0002", builtAt: "2026-01-02T00:00:00.000Z" }).status, "current");
  }
});
test("identical build and older build never trigger an update", () => {
  assert.equal(inspectRelease(fixture({ id: current.buildId }), current).status, "current");
  assert.equal(inspectRelease(fixture({ at: "2025-12-31T00:00:00.000Z" }), current).status, "current");
});
test("Windows-only publication does not mark Android as current or needing update", () => {
  assert.equal(inspectRelease(fixture(), android).status, "unknown");
  assert.equal(inspectRelease(fixture({ platform: "android" }), android).status, "available");
});
test("each new build has a different dismissal identity", () => {
  assert.notEqual(inspectRelease(fixture(), current).reminderId, inspectRelease(fixture({ id: "next-build-0003" }), current).reminderId);
});
test("new version supports a legacy release without metadata", () => {
  const release = fixture({ version: "1.2.0" }); release.body = "Legacy release";
  assert.equal(inspectRelease(release, current).status, "available");
  assert.equal(inspectRelease({ ...release, tag_name: "v1.1.0", html_url: RELEASES_URL.replace("latest", "tag/v1.1.0"), assets: fixture().assets }, current).status, "unknown");
});
test("semver ordering is numeric and never recommends an older release", () => {
  assert.equal(compareVersions("1.10.0", "1.9.0"), 1);
  assert.equal(compareVersions("1.1.0", "1.1.0"), 0);
  assert.equal(inspectRelease(fixture({ version: "1.0.0" }), current).status, "current");
});
test("metadata errors, duplicates, hashes, and missing/unuploaded artifacts fail closed", () => {
  const release = fixture();
  for (const altered of [
    { ...release, body: `<!-- ${UPDATE_MARKER}invalid -->` },
    { ...release, body: release.body + release.body },
    { ...release, body: release.body.replace('"schema":1', '"schema":9') },
    { ...release, body: release.body.replace('"platform":"windows"', '"platform":"android"') },
    { ...release, body: release.body.replace('"version":"1.1.0"', '"version":"1.2.0"') },
    { ...release, assets: [] },
    { ...release, assets: [{ ...release.assets[0], digest: null }] },
    { ...release, assets: [{ ...release.assets[0], state: "new" }] },
    { ...release, assets: [{ ...release.assets[0], browser_download_url: "https://evil.example/install" }] },
  ]) assert.equal(inspectRelease(altered, current).status, "unknown");
});
test("draft, prerelease, unsupported tags and foreign URLs are not accepted", () => {
  const release = fixture();
  for (const altered of [{ ...release, draft: true }, { ...release, prerelease: true }, { ...release, html_url: "https://evil.example" }, { ...release, tag_name: "nightly" }, null])
    assert.throws(() => inspectRelease(altered, current));
});
test("malformed build info is rejected and web instructions do not claim newest", () => {
  assert.equal(buildInfoSchema.safeParse({ ...current, builtAt: "invalid" }).success, false);
  assert.equal(inspectRelease(fixture(), { ...current, platform: "web" }).status, "unknown");
});
test("update transport uses fixed unauthenticated GET and coalesces/caches requests", async () => {
  let count = 0, time = 0;
  const checker = createReleaseChecker((async (url, options) => {
    count++;
    assert.equal(url, "https://api.github.com/repos/Alpasto-25/conversation-notes/releases/latest");
    assert.equal(options?.method, "GET");
    assert.equal(options?.body, undefined);
    assert.equal(options?.credentials, "omit");
    assert.equal(options?.redirect, "error");
    assert.equal(new Headers(options?.headers).get("Authorization"), null);
    assert.ok(options?.signal);
    return Response.json(fixture());
  }) as typeof fetch, () => time);
  await Promise.all([checker(), checker(), checker()]);
  assert.equal(count, 1);
  time = 60_001; await checker(); assert.equal(count, 2);
});
test("upstream failures, oversized bodies and invalid JSON are safe, bounded and cached", async () => {
  for (const response of [new Response("synthetic-private-body", { status: 403 }), new Response("not-json"), new Response("x".repeat(131073))]) {
    let count = 0;
    const checker = createReleaseChecker((async () => { count++; return response; }) as typeof fetch);
    await assert.rejects(checker(), error => error instanceof Error && !error.message.includes("synthetic-private-body"));
    await assert.rejects(checker());
    assert.equal(count, 1);
  }
});
test("a manual update check bypasses settled success and failure caches, but joins an active request", async () => {
  let calls = 0;
  const checker = createReleaseChecker((async () => {
    calls++;
    await new Promise(resolve => setTimeout(resolve, 5));
    return calls === 1 ? new Response("not available", {status:503}) : Response.json(fixture({version:`1.1.${calls}`}));
  }) as typeof fetch);
  await assert.rejects(checker());
  await assert.rejects(checker());
  assert.equal(calls, 1);
  const [manual, concurrent] = await Promise.all([checker(true), checker(true)]);
  assert.deepEqual(manual, concurrent);
  assert.equal(calls, 2);
  assert.equal((manual as {tag_name:string}).tag_name, 'v1.1.2');
  await checker();
  assert.equal(calls, 2);
  assert.equal((await checker(true) as {tag_name:string}).tag_name, 'v1.1.3');
  assert.equal(calls, 3);
});
test("native download methods and UI point at the same fixed Quark share", async () => {
  const url = new URL(QUARK_DOWNLOAD_URL);
  assert.equal(url.origin, 'https://pan.quark.cn');
  assert.equal(url.searchParams.get('pwd'), QUARK_EXTRACTION_CODE);
  for (const file of ['../desktop/Main.cs','../android/src/local/conversation/notes/MainActivity.java']) {
    const source = await readFile(new URL(file, import.meta.url), 'utf8');
    assert(source.includes(`\"${QUARK_DOWNLOAD_URL}\"`));
    assert(source.includes('\"openQuark\"'));
    assert(source.includes('\"openRelease\"'));
    assert(source.includes('\"downloadUpdate\"'));
  }
});

test("in-app direct download validates official asset URLs, redirect hosts, SHA-256, and preserves all three UI channels", () => {
  const winRelease = fixture({ platform: "windows", version: "1.1.7" });
  const inspected = inspectRelease(winRelease, current);
  assert.equal(inspected.status, "available");
  assert.deepEqual(inspected.download, {
    version: "1.1.7",
    asset: "ConversationNotes-Setup-1.1.7-x64.exe",
    url: "https://github.com/Alpasto-25/conversation-notes/releases/download/v1.1.7/ConversationNotes-Setup-1.1.7-x64.exe",
    size: 100,
    sha256: "a".repeat(64),
  });
  assert.deepEqual(resolveReleaseDownload(winRelease, "windows"), inspected.download);
  assert.throws(() => resolveReleaseDownload(winRelease, "android"), /本系统安装包/);

  assert.equal(
    isAllowedUpdateAssetUrl(
      "https://github.com/Alpasto-25/conversation-notes/releases/download/v1.1.7/ConversationNotes-Setup-1.1.7-x64.exe",
      "windows",
      "1.1.7",
    ),
    true,
  );
  assert.equal(
    isAllowedUpdateAssetUrl(
      "https://github.com/Alpasto-25/conversation-notes/releases/download/v1.1.7/conversation-notes-1.1.7.apk",
      "android",
      "1.1.7",
    ),
    true,
  );
  for (const rejected of [
    "http://github.com/Alpasto-25/conversation-notes/releases/download/v1.1.7/ConversationNotes-Setup-1.1.7-x64.exe",
    "https://github.com/other/repo/releases/download/v1.1.7/ConversationNotes-Setup-1.1.7-x64.exe",
    "https://github.com/Alpasto-25/conversation-notes/releases/download/v1.1.7/ConversationNotes-Setup-1.1.7-x64.exe?token=1",
    "https://github.com/Alpasto-25/conversation-notes/releases/download/v1.1.7/conversation-notes-1.1.7.apk",
  ]) {
    assert.equal(isAllowedUpdateAssetUrl(rejected, "windows", "1.1.7"), false);
  }

  for (const allowedRedirect of [
    "https://objects.githubusercontent.com/github-production-release-asset-2e65be/123?X-Amz-Signature=abc",
    "https://release-assets.githubusercontent.com/github-production-release-asset/456",
    "https://github.com/Alpasto-25/conversation-notes/releases/download/v1.1.7/ConversationNotes-Setup-1.1.7-x64.exe",
  ]) {
    assert.equal(isAllowedUpdateRedirectUrl(allowedRedirect), true);
  }
  for (const rejectedRedirect of [
    "http://objects.githubusercontent.com/asset",
    "https://githubusercontent.com.evil.example/asset",
    "https://user@objects.githubusercontent.com/asset",
    "https://objects.githubusercontent.com:8443/asset",
    "https://objects.githubusercontent.com/asset#frag",
  ]) {
    assert.equal(isAllowedUpdateRedirectUrl(rejectedRedirect), false);
  }

  const html = renderToStaticMarkup(createElement(UpdateDownloads, { result: inspected }));
  assert.match(html, /软件内直接下载 v1\.1\.7/);
  assert.match(html, /夸克网盘下载/);
  assert.match(html, /GitHub 发布页/);
  assert.ok(html.includes(QUARK_EXTRACTION_CODE));
  assert.ok(html.includes(QUARK_DOWNLOAD_URL));
  assert.ok(html.includes(RELEASES_URL));
});
