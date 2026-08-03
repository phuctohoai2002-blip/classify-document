/* ==========================================================
   KNOWLEDGE VAULT — STORAGE
========================================================== */

"use strict";

(() => {
  const KEY = "knowledgeVault.data.v2";
  const LEGACY_KEYS = ["knowledgeVault.data", "knowledgeVault.bookmarks"];
  const UI_KEY = "knowledgeVault.ui.v2";
  const VERSION = 2;
  const MAX_FOLDER_DEPTH = 3;

  const DEFAULT_UI = {
    view: "dashboard",
    sort: "newest",
    viewMode: "grid",
    folderLevel1Filter: "all",
    folderLevel2Filter: "all",
    folderLevel3Filter: "all",
    sourceFilter: "all",
    expandedFolderIds: []
  };

  class VaultError extends Error {
    constructor(message, code = "VAULT_ERROR") {
      super(message);
      this.name = "VaultError";
      this.code = code;
    }
  }

  const now = () => new Date().toISOString();
  const clean = value => String(value ?? "").replace(/\s+/g, " ").trim();
  const clone = value => typeof structuredClone === "function"
    ? structuredClone(value)
    : JSON.parse(JSON.stringify(value));
  const parse = (value, fallback) => {
    try {
      return JSON.parse(value);
    } catch {
      return fallback;
    }
  };
  const createId = prefix => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
  const bool = value => typeof value === "boolean"
    ? value
    : ["true", "1", "yes", "y", "on"].includes(clean(value).toLowerCase());
  const normalizeTags = value => {
    const values = Array.isArray(value) ? value : String(value ?? "").split(/[,;|]/);
    const seen = new Set();
    return values.map(clean).filter(tag => {
      const key = tag.toLowerCase();
      if (!tag || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  };

  function normalizeUrl(value) {
    let raw = clean(value);
    if (!raw) throw new VaultError("URL không được để trống.", "INVALID_URL");
    if (!/^[a-z][a-z\d+.-]*:/i.test(raw)) raw = `https://${raw}`;

    let url;
    try {
      url = new URL(raw);
    } catch {
      throw new VaultError("URL không hợp lệ.", "INVALID_URL");
    }

    if (!["http:", "https:"].includes(url.protocol)) {
      throw new VaultError("Chỉ hỗ trợ URL http:// hoặc https://.", "INVALID_URL");
    }

    url.hash = "";
    ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "fbclid", "gclid"]
      .forEach(key => url.searchParams.delete(key));

    if (url.pathname !== "/") url.pathname = url.pathname.replace(/\/+$/, "");
    return url.href;
  }

  function domain(url) {
    try {
      return new URL(url).hostname.replace(/^www\./i, "");
    } catch {
      return "";
    }
  }

  function detectSource(url) {
    const host = domain(url).toLowerCase();
    if (/facebook\.com|fb\.watch/.test(host)) return "Facebook";
    if (/threads\.net/.test(host)) return "Threads";
    if (/youtube\.com|youtu\.be/.test(host)) return "YouTube";
    if (/tiktok\.com/.test(host)) return "TikTok";
    if (/instagram\.com/.test(host)) return "Instagram";
    if (/drive\.google\.com|docs\.google\.com/.test(host)) return "Google Drive";
    if (/spotify\.com|podcasts\.apple\.com|soundcloud\.com/.test(host)) return "Podcast";
    return "Website";
  }

  function normalizeFolders(rawFolders = []) {
    const folders = rawFolders
      .filter(item => item && typeof item === "object")
      .map(item => ({
        id: clean(item.id) || createId("folder"),
        name: clean(item.name) || "Untitled folder",
        parentId: clean(item.parentId) || null,
        level: Number(item.level) || 0,
        createdAt: item.createdAt || now(),
        updatedAt: item.updatedAt || item.createdAt || now()
      }));

    const byId = new Map(folders.map(folder => [folder.id, folder]));

    const resolveLevel = (folder, trail = new Set()) => {
      if (!folder) return 0;
      if (trail.has(folder.id)) {
        folder.parentId = null;
        folder.level = 1;
        return 1;
      }
      if (!folder.parentId || !byId.has(folder.parentId)) {
        folder.parentId = null;
        folder.level = 1;
        return 1;
      }
      trail.add(folder.id);
      const parent = byId.get(folder.parentId);
      const candidateLevel = resolveLevel(parent, trail) + 1;
      if (candidateLevel > MAX_FOLDER_DEPTH) {
        folder.parentId = null;
        folder.level = 1;
      } else {
        folder.level = candidateLevel;
      }
      return folder.level;
    };

    folders.forEach(folder => resolveLevel(folder));
    return folders;
  }

  function blankData() {
    return {
      version: VERSION,
      folders: [],
      bookmarks: [],
      updatedAt: now()
    };
  }

  function migrateLegacy() {
    for (const key of LEGACY_KEYS) {
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      const parsed = parse(raw, null);
      if (!parsed) continue;

      if (Array.isArray(parsed)) {
        return {
          ...blankData(),
          bookmarks: parsed
        };
      }

      return {
        ...blankData(),
        folders: Array.isArray(parsed.folders) ? parsed.folders : [],
        bookmarks: Array.isArray(parsed.bookmarks) ? parsed.bookmarks : []
      };
    }
    return null;
  }

  function read() {
    const parsed = parse(localStorage.getItem(KEY), null) || migrateLegacy() || blankData();
    const folders = normalizeFolders(parsed.folders || []);
    const folderIds = new Set(folders.map(folder => folder.id));

    const bookmarks = (parsed.bookmarks || [])
      .filter(item => item && typeof item === "object")
      .map(item => {
        let url;
        try {
          url = normalizeUrl(item.url);
        } catch {
          return null;
        }
        const folderId = folderIds.has(item.folderId) ? item.folderId : null;
        return {
          id: clean(item.id) || createId("bookmark"),
          url,
          domain: domain(url),
          title: clean(item.title) || domain(url),
          folderId,
          source: clean(item.source) || detectSource(url),
          captureMethod: clean(item.captureMethod) || "manual",
          tags: normalizeTags(item.tags),
          description: clean(item.description),
          favorite: bool(item.favorite),
          archived: bool(item.archived),
          createdAt: item.createdAt || now(),
          updatedAt: item.updatedAt || item.createdAt || now(),
          metadata: item.metadata && typeof item.metadata === "object" ? item.metadata : {}
        };
      })
      .filter(Boolean);

    return {
      version: VERSION,
      folders,
      bookmarks,
      updatedAt: parsed.updatedAt || now()
    };
  }

  function emit(type, detail = {}) {
    window.dispatchEvent(new CustomEvent("knowledgevault:storage-change", {
      detail: { type, ...detail, timestamp: now() }
    }));
  }

  function write(data, eventType = "write", detail = {}) {
    const payload = {
      version: VERSION,
      folders: normalizeFolders(data.folders || []),
      bookmarks: data.bookmarks || [],
      updatedAt: now()
    };

    try {
      localStorage.setItem(KEY, JSON.stringify(payload));
    } catch {
      throw new VaultError("Không thể lưu dữ liệu. Bộ nhớ trình duyệt có thể đã đầy.", "WRITE_FAILED");
    }

    emit(eventType, detail);
    return clone(payload);
  }

  function getAll() {
    return clone(read().bookmarks);
  }

  function getFolders() {
    return clone(read().folders);
  }

  function getBookmark(id) {
    const item = read().bookmarks.find(bookmark => bookmark.id === id);
    return item ? clone(item) : null;
  }

  function getFolder(id) {
    const item = read().folders.find(folder => folder.id === id);
    return item ? clone(item) : null;
  }

  function descendants(folderId, folders = read().folders) {
    const result = [];
    const walk = parentId => folders
      .filter(folder => folder.parentId === parentId)
      .forEach(folder => {
        result.push(folder.id);
        walk(folder.id);
      });
    walk(folderId);
    return result;
  }

  function folderDepth(folderId, folders = read().folders) {
    return folders.find(folder => folder.id === folderId)?.level || 0;
  }

  function getFolderLevels(folderId, folders = read().folders) {
    const levels = { level1: null, level2: null, level3: null };
    let current = folders.find(folder => folder.id === folderId) || null;
    let guard = 0;

    while (current && guard++ < 5) {
      levels[`level${current.level}`] = clone(current);
      current = current.parentId
        ? folders.find(folder => folder.id === current.parentId) || null
        : null;
    }

    return levels;
  }

  function folderPath(folderId, folders = read().folders) {
    const levels = getFolderLevels(folderId, folders);
    return [levels.level1?.name, levels.level2?.name, levels.level3?.name]
      .filter(Boolean)
      .join(" / ");
  }

  function siblingDuplicate(name, parentId, folderId, folders) {
    return folders.some(folder =>
      folder.id !== folderId &&
      folder.parentId === parentId &&
      folder.name.toLowerCase() === name.toLowerCase()
    );
  }

  function sanitizeFolder(input, existing = null, folders = read().folders) {
    const name = clean(input.name ?? existing?.name);
    if (!name) throw new VaultError("Tên folder không được để trống.", "INVALID_FOLDER");

    const parentId = clean(input.parentId ?? existing?.parentId) || null;
    const id = existing?.id || clean(input.id) || createId("folder");
    const parent = parentId ? folders.find(folder => folder.id === parentId) : null;

    if (parentId && !parent) throw new VaultError("Folder cha không tồn tại.", "INVALID_PARENT");
    if (parentId === id) throw new VaultError("Folder không thể là cha của chính nó.", "CYCLE");
    if (parentId && descendants(id, folders).includes(parentId)) {
      throw new VaultError("Không thể chọn folder con làm folder cha.", "CYCLE");
    }

    const level = parent ? parent.level + 1 : 1;
    if (level > MAX_FOLDER_DEPTH) {
      throw new VaultError("Chỉ cho phép tối đa 3 cấp folder.", "MAX_DEPTH");
    }

    const childDepth = existing
      ? Math.max(0, ...descendants(id, folders).map(childId => folderDepth(childId, folders) - existing.level))
      : 0;
    if (level + childDepth > MAX_FOLDER_DEPTH) {
      throw new VaultError("Thay đổi này làm cây folder vượt quá 3 cấp.", "MAX_DEPTH");
    }

    if (siblingDuplicate(name, parentId, id, folders)) {
      throw new VaultError("Tên folder đã tồn tại cùng cấp.", "DUPLICATE_FOLDER");
    }

    return {
      id,
      name,
      parentId,
      level,
      createdAt: existing?.createdAt || input.createdAt || now(),
      updatedAt: now()
    };
  }

  function sanitizeBookmark(input, existing = null, folders = read().folders) {
    const url = normalizeUrl(input.url ?? existing?.url);
    const folderId = clean(input.folderId ?? existing?.folderId) || null;
    if (folderId && !folders.some(folder => folder.id === folderId)) {
      throw new VaultError("Folder không tồn tại.", "INVALID_FOLDER");
    }

    return {
      id: existing?.id || clean(input.id) || createId("bookmark"),
      url,
      domain: domain(url),
      title: clean(input.title ?? existing?.title) || domain(url),
      folderId,
      source: clean(input.source ?? existing?.source) || detectSource(url),
      captureMethod: clean(input.captureMethod ?? existing?.captureMethod) || "manual",
      tags: normalizeTags(input.tags ?? existing?.tags),
      description: clean(input.description ?? existing?.description),
      favorite: bool(input.favorite ?? existing?.favorite),
      archived: bool(input.archived ?? existing?.archived),
      createdAt: existing?.createdAt || input.createdAt || now(),
      updatedAt: now(),
      metadata: {
        ...(existing?.metadata || {}),
        ...(input.metadata && typeof input.metadata === "object" ? input.metadata : {})
      }
    };
  }

  const urlKey = url => normalizeUrl(url).toLowerCase();

  function addBookmark(input, { allowDuplicate = false } = {}) {
    const data = read();
    const bookmark = sanitizeBookmark(input, null, data.folders);
    if (!allowDuplicate && data.bookmarks.some(item => urlKey(item.url) === urlKey(bookmark.url))) {
      throw new VaultError("URL này đã tồn tại.", "DUPLICATE_URL");
    }
    data.bookmarks.unshift(bookmark);
    write(data, "bookmark-add", { id: bookmark.id });
    return clone(bookmark);
  }

  function updateBookmark(bookmarkId, changes) {
    const data = read();
    const index = data.bookmarks.findIndex(bookmark => bookmark.id === bookmarkId);
    if (index < 0) throw new VaultError("Không tìm thấy tài liệu.", "NOT_FOUND");

    const bookmark = sanitizeBookmark(
      { ...data.bookmarks[index], ...changes },
      data.bookmarks[index],
      data.folders
    );

    if (data.bookmarks.some((item, itemIndex) => itemIndex !== index && urlKey(item.url) === urlKey(bookmark.url))) {
      throw new VaultError("URL này đã tồn tại.", "DUPLICATE_URL");
    }

    data.bookmarks[index] = bookmark;
    write(data, "bookmark-update", { id: bookmark.id });
    return clone(bookmark);
  }

  function removeBookmark(bookmarkId) {
    return removeBookmarks([bookmarkId]) > 0;
  }

  function removeBookmarks(bookmarkIds) {
    const ids = new Set((bookmarkIds || []).map(clean).filter(Boolean));
    if (!ids.size) return 0;

    const data = read();
    const before = data.bookmarks.length;
    data.bookmarks = data.bookmarks.filter(bookmark => !ids.has(bookmark.id));
    const removed = before - data.bookmarks.length;

    if (removed) write(data, "bookmark-bulk-remove", { ids: [...ids], removed });
    return removed;
  }

  function addFolder(input) {
    const data = read();
    const folder = sanitizeFolder(input, null, data.folders);
    data.folders.push(folder);
    write(data, "folder-add", { id: folder.id });
    return clone(folder);
  }

  function updateFolder(folderId, changes) {
    const data = read();
    const index = data.folders.findIndex(folder => folder.id === folderId);
    if (index < 0) throw new VaultError("Không tìm thấy folder.", "NOT_FOUND");

    const oldLevel = data.folders[index].level;
    const folder = sanitizeFolder({ ...data.folders[index], ...changes }, data.folders[index], data.folders);
    const levelDelta = folder.level - oldLevel;
    data.folders[index] = folder;

    if (levelDelta !== 0) {
      const childIds = new Set(descendants(folderId, data.folders));
      data.folders = data.folders.map(item => childIds.has(item.id)
        ? { ...item, level: item.level + levelDelta, updatedAt: now() }
        : item
      );
    }

    write(data, "folder-update", { id: folder.id });
    return clone(folder);
  }

  function removeFolder(folderId, { moveBookmarksTo = null } = {}) {
    const data = read();
    if (!data.folders.some(folder => folder.id === folderId)) return false;

    const ids = new Set([folderId, ...descendants(folderId, data.folders)]);
    if (moveBookmarksTo && ids.has(moveBookmarksTo)) {
      throw new VaultError("Folder đích không hợp lệ.", "INVALID_TARGET");
    }

    data.bookmarks = data.bookmarks.map(bookmark => ids.has(bookmark.folderId)
      ? { ...bookmark, folderId: moveBookmarksTo || null, updatedAt: now() }
      : bookmark
    );
    data.folders = data.folders.filter(folder => !ids.has(folder.id));
    write(data, "folder-remove", { id: folderId });
    return true;
  }

  function findFolder(name, parentId, folders) {
    const normalized = clean(name).toLowerCase();
    return folders.find(folder => folder.parentId === parentId && folder.name.toLowerCase() === normalized) || null;
  }

  function ensureFolderLevels(level1Name, level2Name = "", level3Name = "") {
    const names = [clean(level1Name), clean(level2Name), clean(level3Name)];
    if (!names[0] && (names[1] || names[2])) {
      throw new VaultError("Folder cấp 2 hoặc 3 cần có folder cấp 1.", "INVALID_FOLDER_LEVELS");
    }
    if (!names[1] && names[2]) {
      throw new VaultError("Folder cấp 3 cần có folder cấp 2.", "INVALID_FOLDER_LEVELS");
    }
    if (!names[0]) return null;

    const data = read();
    let parentId = null;
    let lastFolder = null;

    names.forEach((name, index) => {
      if (!name) return;
      let folder = findFolder(name, parentId, data.folders);
      if (!folder) {
        folder = sanitizeFolder({ name, parentId }, null, data.folders);
        data.folders.push(folder);
      }
      if (folder.level !== index + 1) {
        throw new VaultError(`Folder “${name}” không đúng cấp ${index + 1}.`, "INVALID_FOLDER_LEVELS");
      }
      parentId = folder.id;
      lastFolder = folder;
    });

    write(data, "folder-chain-ensure", { folderId: lastFolder?.id || null });
    return lastFolder ? clone(lastFolder) : null;
  }

  function ensureFolderPath(path) {
    const parts = String(path ?? "").split(/[\/>]/).map(clean).filter(Boolean);
    if (parts.length > MAX_FOLDER_DEPTH) {
      throw new VaultError("Folder path vượt quá 3 cấp.", "MAX_DEPTH");
    }
    return ensureFolderLevels(parts[0] || "", parts[1] || "", parts[2] || "");
  }

  function upsertMany(items, { duplicateStrategy = "skip" } = {}) {
    const result = { imported: 0, updated: 0, skipped: 0, failed: 0, errors: [] };

    for (const [index, item] of (items || []).entries()) {
      try {
        let level1 = clean(item.folderLevel1);
        let level2 = clean(item.folderLevel2);
        let level3 = clean(item.folderLevel3);

        if (!level1 && item.folderPath) {
          [level1, level2, level3] = String(item.folderPath)
            .split(/[\/>]/)
            .map(clean)
            .slice(0, 3);
        }

        const folder = ensureFolderLevels(level1, level2, level3);
        const payload = {
          ...item,
          folderId: folder?.id || null,
          source: clean(item.source) || detectSource(item.url),
          captureMethod: item.captureMethod || "import"
        };

        const existing = getAll().find(bookmark => urlKey(bookmark.url) === urlKey(payload.url));
        if (existing && duplicateStrategy === "skip") {
          result.skipped++;
          continue;
        }
        if (existing && duplicateStrategy === "update") {
          updateBookmark(existing.id, payload);
          result.updated++;
          continue;
        }

        addBookmark(payload, { allowDuplicate: duplicateStrategy === "keep" });
        result.imported++;
      } catch (error) {
        result.failed++;
        result.errors.push({ index, message: error.message });
      }
    }

    emit("bulk-import", { result });
    return result;
  }

  function stats() {
    const data = read();
    const active = data.bookmarks.filter(bookmark => !bookmark.archived);
    return {
      total: active.length,
      all: data.bookmarks.length,
      folders: data.folders.length,
      tags: new Set(active.flatMap(bookmark => bookmark.tags.map(tag => tag.toLowerCase()))).size,
      favorites: active.filter(bookmark => bookmark.favorite).length,
      archive: data.bookmarks.filter(bookmark => bookmark.archived).length,
      inbox: active.filter(bookmark => !bookmark.folderId).length
    };
  }

  function sources() {
    const map = new Map();
    read().bookmarks
      .filter(bookmark => !bookmark.archived)
      .forEach(bookmark => map.set(bookmark.source, (map.get(bookmark.source) || 0) + 1));

    return [...map.entries()]
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "vi"));
  }

  function ui() {
    return { ...DEFAULT_UI, ...parse(localStorage.getItem(UI_KEY), {}) };
  }

  function saveUi(changes) {
    const next = { ...ui(), ...changes };
    localStorage.setItem(UI_KEY, JSON.stringify(next));
    return clone(next);
  }

  function usage() {
    const bytes = new Blob([
      localStorage.getItem(KEY) || "",
      localStorage.getItem(UI_KEY) || ""
    ]).size;
    return { bytes, kb: +(bytes / 1024).toFixed(2) };
  }

  function exportJSON() {
    return JSON.stringify({
      app: "Knowledge Vault",
      version: VERSION,
      exportedAt: now(),
      ...read()
    }, null, 2);
  }

  const csvCell = value => `"${String(Array.isArray(value) ? value.join(", ") : value ?? "").replace(/"/g, '""')}"`;

  function exportCSV() {
    const data = read();
    const columns = [
      "url",
      "title",
      "folderLevel1",
      "folderLevel2",
      "folderLevel3",
      "source",
      "tags",
      "description",
      "favorite",
      "archived",
      "createdAt"
    ];

    const rows = [columns.map(csvCell).join(",")];
    data.bookmarks.forEach(bookmark => {
      const levels = getFolderLevels(bookmark.folderId, data.folders);
      rows.push([
        bookmark.url,
        bookmark.title,
        levels.level1?.name || "",
        levels.level2?.name || "",
        levels.level3?.name || "",
        bookmark.source,
        bookmark.tags,
        bookmark.description,
        bookmark.favorite,
        bookmark.archived,
        bookmark.createdAt
      ].map(csvCell).join(","));
    });

    return `\uFEFF${rows.join("\n")}`;
  }

  function download(content, name, type) {
    const url = URL.createObjectURL(new Blob([content], { type }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = name;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 500);
  }

  function clearAll() {
    localStorage.removeItem(KEY);
    LEGACY_KEYS.forEach(key => localStorage.removeItem(key));
    emit("clear");
  }

  window.KnowledgeVaultStorage = Object.freeze({
    KEY,
    VERSION,
    MAX_FOLDER_DEPTH,
    VaultError,
    normalizeUrl,
    normalizeTags,
    detectSource,
    sanitizeBookmark,
    getAll,
    getFolders,
    getBookmark,
    getFolder,
    folderDepth,
    folderPath,
    getFolderLevels,
    descendants,
    addBookmark,
    updateBookmark,
    removeBookmark,
    removeBookmarks,
    addFolder,
    updateFolder,
    removeFolder,
    ensureFolderLevels,
    ensureFolderPath,
    upsertMany,
    stats,
    sources,
    ui,
    saveUi,
    usage,
    exportJSON,
    exportCSV,
    downloadJSON: () => download(exportJSON(), "knowledge-vault-backup.json", "application/json"),
    downloadCSV: () => download(exportCSV(), "knowledge-vault-bookmarks.csv", "text/csv"),
    toggleFavorite: id => {
      const bookmark = getBookmark(id);
      if (!bookmark) throw new VaultError("Không tìm thấy tài liệu.", "NOT_FOUND");
      return updateBookmark(id, { favorite: !bookmark.favorite });
    },
    toggleArchive: id => {
      const bookmark = getBookmark(id);
      if (!bookmark) throw new VaultError("Không tìm thấy tài liệu.", "NOT_FOUND");
      return updateBookmark(id, { archived: !bookmark.archived });
    },
    clearAll
  });
})();
