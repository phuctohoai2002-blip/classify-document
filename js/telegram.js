/* ==========================================================
   KNOWLEDGE VAULT — TELEGRAM SKELETON
========================================================== */

"use strict";

(() => {
  const $ = selector => document.querySelector(selector);
  const storage = () => window.KnowledgeVaultStorage;
  const clean = value => String(value ?? "").trim();

  function extractUrl(text) {
    const match = String(text || "").match(/https?:\/\/[^\s<>"']+/i);
    return match ? match[0].replace(/[),.;!?]+$/, "") : "";
  }

  function labeled(text, names) {
    for (const line of String(text || "").split(/\r?\n/)) {
      for (const name of names) {
        const match = line.trim().match(new RegExp(`^${name}\\s*[:=-]\\s*(.+)$`, "i"));
        if (match) return clean(match[1]);
      }
    }
    return "";
  }

  function parseSharedText(text) {
    const url = extractUrl(text);
    const tagLine = labeled(text, ["tags?", "thẻ", "the"]);
    const hashtags = [...String(text || "").matchAll(/#([\p{L}\p{N}_-]+)/gu)].map(match => match[1]);
    const tags = [...new Set([
      ...(tagLine ? tagLine.split(/[,;|]/).map(clean) : []),
      ...hashtags
    ].filter(Boolean))];

    let folderLevel1 = labeled(text, ["folder level 1", "folder lv1", "folder 1", "folder cấp 1", "thư mục cấp 1", "thu muc cap 1"]);
    let folderLevel2 = labeled(text, ["folder level 2", "folder lv2", "folder 2", "folder cấp 2", "thư mục cấp 2", "thu muc cap 2"]);
    let folderLevel3 = labeled(text, ["folder level 3", "folder lv3", "folder 3", "folder cấp 3", "thư mục cấp 3", "thu muc cap 3"]);

    const legacyFolder = labeled(text, ["folder", "thư mục", "thu muc"]);
    if (!folderLevel1 && legacyFolder) {
      [folderLevel1, folderLevel2, folderLevel3] = legacyFolder
        .split(/[\/>]/)
        .map(clean)
        .slice(0, 3);
    }

    const metadataPattern = /^(title|tiêu đề|tieu de|folder|thư mục|thu muc|tags?|thẻ|the)\s*[:=-]/i;
    const description = String(text || "")
      .replace(url, "")
      .replace(/#[\p{L}\p{N}_-]+/gu, " ")
      .split(/\r?\n/)
      .filter(line => !metadataPattern.test(line.trim()))
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();

    return {
      url,
      title: labeled(text, ["title", "tiêu đề", "tieu de"]),
      folderLevel1,
      folderLevel2,
      folderLevel3,
      tags,
      description,
      source: url ? storage().detectSource(url) : "Website",
      captureMethod: "telegram"
    };
  }

  function saveMessage(text, { duplicateStrategy = "skip" } = {}) {
    const parsed = parseSharedText(text);
    if (!parsed.url) throw new Error("Tin nhắn không có URL.");

    const folder = storage().ensureFolderLevels(
      parsed.folderLevel1,
      parsed.folderLevel2,
      parsed.folderLevel3
    );

    const existing = storage().getAll().find(bookmark =>
      storage().normalizeUrl(bookmark.url) === storage().normalizeUrl(parsed.url)
    );

    const payload = {
      ...parsed,
      folderId: folder?.id || null
    };

    let result;
    if (existing && duplicateStrategy === "skip") {
      result = { status: "skipped", bookmark: existing };
    } else if (existing && duplicateStrategy === "update") {
      result = { status: "updated", bookmark: storage().updateBookmark(existing.id, payload) };
    } else {
      result = {
        status: "imported",
        bookmark: storage().addBookmark(payload, { allowDuplicate: duplicateStrategy === "keep" })
      };
    }

    window.dispatchEvent(new CustomEvent("knowledgevault:telegram-bookmark", {
      detail: { result }
    }));

    return result;
  }

  function open() {
    $("#telegramModal").classList.remove("hidden");
    document.body.classList.add("modal-open");
  }

  function close() {
    $("#telegramModal").classList.add("hidden");
    document.body.classList.remove("modal-open");
  }

  function init() {
    const modal = $("#telegramModal");
    $("#openTelegramButton").onclick = open;
    $("#closeTelegramModalButton").onclick = close;
    $("#closeTelegramInfoButton").onclick = close;
    modal.onclick = event => {
      if (event.target === modal) close();
    };
  }

  window.KnowledgeVaultTelegram = Object.freeze({
    open,
    close,
    parseSharedText,
    saveMessage
  });

  document.readyState === "loading"
    ? document.addEventListener("DOMContentLoaded", init, { once: true })
    : init();
})();
