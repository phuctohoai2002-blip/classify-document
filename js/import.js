/* ==========================================================
   KNOWLEDGE VAULT — IMPORT CSV / JSON
========================================================== */

"use strict";

(() => {
  const MAX_FILE_SIZE = 5 * 1024 * 1024;
  const state = { file: null, rows: [], preview: [], busy: false };
  const dom = {};

  const $ = selector => document.querySelector(selector);
  const storage = () => window.KnowledgeVaultStorage;
  const clean = value => String(value ?? "").trim();
  const escapeHtml = value => {
    const element = document.createElement("div");
    element.textContent = String(value ?? "");
    return element.innerHTML;
  };
  const bool = value => ["true", "1", "yes", "y", "on"].includes(clean(value).toLowerCase());
  const normalizeHeader = value => clean(value)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

  function open() {
    dom.modal.classList.remove("hidden");
    document.body.classList.add("modal-open");
  }

  function close() {
    if (state.busy) return;
    dom.modal.classList.add("hidden");
    document.body.classList.remove("modal-open");
    reset();
  }

  function reset() {
    state.file = null;
    state.rows = [];
    state.preview = [];
    state.busy = false;
    dom.file.value = "";
    dom.body.innerHTML = "";
    dom.preview.classList.add("hidden");
    dom.drop.classList.remove("hidden");
    dom.confirm.disabled = true;
    dom.confirm.textContent = "Import dữ liệu";
    dom.message.className = "notice hidden";
    dom.message.textContent = "";
  }

  function notice(text, type = "") {
    dom.message.textContent = text;
    dom.message.className = `notice ${type}`.trim();
  }

  function detectDelimiter(text) {
    const firstLine = text.split(/\r?\n/, 1)[0] || "";
    const candidates = [",", ";", "\t"];
    return candidates.sort((a, b) =>
      (firstLine.split(b).length - 1) - (firstLine.split(a).length - 1)
    )[0];
  }

  function parseCsvMatrix(text, delimiter) {
    const rows = [];
    let row = [];
    let cell = "";
    let quoted = false;

    for (let index = 0; index < text.length; index++) {
      const character = text[index];

      if (quoted) {
        if (character === '"' && text[index + 1] === '"') {
          cell += '"';
          index++;
        } else if (character === '"') {
          quoted = false;
        } else {
          cell += character;
        }
        continue;
      }

      if (character === '"') {
        quoted = true;
      } else if (character === delimiter) {
        row.push(cell);
        cell = "";
      } else if (character === "\n" || character === "\r") {
        if (character === "\r" && text[index + 1] === "\n") index++;
        row.push(cell);
        cell = "";
        if (row.some(value => clean(value))) rows.push(row);
        row = [];
      } else {
        cell += character;
      }
    }

    row.push(cell);
    if (row.some(value => clean(value))) rows.push(row);
    return rows;
  }

  function parseCSV(text) {
    const content = String(text ?? "").replace(/^\uFEFF/, "");
    const matrix = parseCsvMatrix(content, detectDelimiter(content));
    if (matrix.length < 2) throw new Error("CSV không có dữ liệu.");

    const aliases = {
      url: ["url", "link", "duongdan"],
      title: ["title", "tieude", "name", "ten"],
      folderLevel1: ["folderlevel1", "folderlv1", "folder1", "level1", "thumuccap1", "foldercap1"],
      folderLevel2: ["folderlevel2", "folderlv2", "folder2", "level2", "thumuccap2", "foldercap2"],
      folderLevel3: ["folderlevel3", "folderlv3", "folder3", "level3", "thumuccap3", "foldercap3"],
      folderPath: ["folderpath", "folder", "thumuc"],
      source: ["source", "nguon"],
      tags: ["tags", "tag", "the"],
      description: ["description", "note", "ghichu", "mota"],
      favorite: ["favorite", "yeuthich"],
      archived: ["archived", "luutru"],
      createdAt: ["createdat", "date", "ngaytao"]
    };

    const headers = matrix[0].map(normalizeHeader);
    const indexes = {};
    Object.entries(aliases).forEach(([field, values]) => {
      indexes[field] = headers.findIndex(header => values.includes(header));
    });

    if (indexes.url < 0) throw new Error('Thiếu cột "url".');

    return matrix.slice(1).map(row => {
      const item = {};
      Object.keys(aliases).forEach(field => {
        item[field] = indexes[field] >= 0 ? row[indexes[field]] ?? "" : "";
      });
      return item;
    });
  }

  function parseJSON(text) {
    let parsed;
    try {
      parsed = JSON.parse(String(text ?? "").replace(/^\uFEFF/, ""));
    } catch (error) {
      throw new Error(`JSON không hợp lệ: ${error.message}`);
    }

    const rows = Array.isArray(parsed)
      ? parsed
      : parsed.bookmarks || parsed.data || parsed.items;

    if (!Array.isArray(rows)) {
      throw new Error('JSON phải là mảng hoặc có trường "bookmarks".');
    }
    return rows;
  }

  function normalizeFolderFields(raw) {
    let level1 = clean(raw.folderLevel1);
    let level2 = clean(raw.folderLevel2);
    let level3 = clean(raw.folderLevel3);

    if (!level1 && raw.folderPath) {
      [level1, level2, level3] = String(raw.folderPath)
        .split(/[\/>]/)
        .map(clean)
        .slice(0, 3);
    }

    if (!level1 && (level2 || level3)) {
      throw new Error("Folder cấp 2/3 cần có folder cấp 1.");
    }
    if (!level2 && level3) {
      throw new Error("Folder cấp 3 cần có folder cấp 2.");
    }

    return { level1, level2, level3 };
  }

  function validate(rows) {
    const existing = new Set(storage().getAll().map(item => storage().normalizeUrl(item.url)));
    const seen = new Set();

    return rows.map((raw, index) => {
      try {
        if (!raw || typeof raw !== "object") throw new Error("Bản ghi không hợp lệ.");

        const url = storage().normalizeUrl(raw.url || raw.URL || raw.link);
        const folders = normalizeFolderFields(raw);
        const duplicate = existing.has(url) || seen.has(url);
        seen.add(url);

        return {
          index,
          status: duplicate ? "duplicate" : "valid",
          message: duplicate ? "URL đã tồn tại hoặc trùng trong file." : "",
          raw: {
            ...raw,
            url,
            folderLevel1: folders.level1,
            folderLevel2: folders.level2,
            folderLevel3: folders.level3,
            source: clean(raw.source) || storage().detectSource(url),
            tags: storage().normalizeTags(raw.tags),
            favorite: bool(raw.favorite),
            archived: bool(raw.archived),
            captureMethod: "import"
          }
        };
      } catch (error) {
        return {
          index,
          status: "invalid",
          message: error.message,
          raw: raw || {}
        };
      }
    });
  }

  function renderPreview() {
    dom.body.innerHTML = "";

    state.preview.slice(0, 100).forEach(item => {
      const row = document.createElement("tr");
      row.innerHTML = `
        <td><span class="row-status ${item.status}">${item.status === "valid" ? "Hợp lệ" : item.status === "duplicate" ? "Trùng" : "Lỗi"}</span></td>
        <td>${escapeHtml(item.raw.url || "—")}</td>
        <td>${escapeHtml(item.raw.title || "—")}</td>
        <td>${escapeHtml(item.raw.folderLevel1 || "—")}</td>
        <td>${escapeHtml(item.raw.folderLevel2 || "—")}</td>
        <td>${escapeHtml(item.raw.folderLevel3 || "—")}</td>
        <td>${escapeHtml(item.raw.source || "Website")}</td>
      `;
      if (item.message) row.title = item.message;
      dom.body.appendChild(row);
    });

    const valid = state.preview.filter(item => item.status === "valid").length;
    const duplicate = state.preview.filter(item => item.status === "duplicate").length;
    const invalid = state.preview.filter(item => item.status === "invalid").length;

    dom.summary.textContent = `${valid} hợp lệ · ${duplicate} trùng · ${invalid} lỗi`;
    dom.preview.classList.remove("hidden");
    dom.drop.classList.add("hidden");
    dom.confirm.disabled = !state.preview.some(item => item.status !== "invalid");
  }

  async function processFile(file) {
    try {
      if (!file || file.size === 0) throw new Error("File trống.");
      if (file.size > MAX_FILE_SIZE) throw new Error("File vượt quá 5 MB.");

      const extension = file.name.split(".").pop().toLowerCase();
      if (!["csv", "json"].includes(extension)) throw new Error("Chỉ hỗ trợ CSV hoặc JSON.");

      state.file = file;
      notice(`Đang đọc ${file.name}...`);
      const text = await file.text();
      state.rows = extension === "csv" ? parseCSV(text) : parseJSON(text);
      state.preview = validate(state.rows);
      renderPreview();
      notice(`${file.name} đã sẵn sàng.`);
    } catch (error) {
      notice(error.message, "error");
    }
  }

  function confirmImport() {
    const rows = state.preview
      .filter(item => item.status !== "invalid")
      .map(item => item.raw);

    state.busy = true;
    dom.confirm.disabled = true;
    dom.confirm.textContent = "Đang import...";

    try {
      const result = storage().upsertMany(rows, {
        duplicateStrategy: dom.strategy.value
      });

      notice(
        `Hoàn tất: ${result.imported} mới · ${result.updated} cập nhật · ${result.skipped} bỏ qua · ${result.failed} lỗi`,
        result.failed ? "error" : "success"
      );

      window.dispatchEvent(new CustomEvent("knowledgevault:import-complete", {
        detail: { result }
      }));

      setTimeout(() => {
        state.busy = false;
        dom.confirm.textContent = "Import dữ liệu";
        close();
      }, 900);
    } catch (error) {
      state.busy = false;
      dom.confirm.textContent = "Import dữ liệu";
      notice(error.message, "error");
    }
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

  function downloadCsvTemplate() {
    const csv = [
      ["url", "title", "folderLevel1", "folderLevel2", "folderLevel3", "source", "tags", "description", "favorite", "archived"],
      ["https://youtube.com/example", "English lesson", "Learning", "Ngoại ngữ", "Tiếng Anh", "YouTube", "English, Speaking", "Tài liệu luyện nói", "false", "false"]
    ].map(row => row.map(value => `"${String(value).replace(/"/g, '""')}"`).join(",")).join("\n");

    download(`\uFEFF${csv}`, "knowledge-vault-template.csv", "text/csv");
  }

  function downloadJsonTemplate() {
    download(JSON.stringify({
      bookmarks: [{
        url: "https://example.com/article",
        title: "Useful article",
        folderLevel1: "Learning",
        folderLevel2: "IT",
        folderLevel3: "JavaScript",
        source: "Website",
        tags: ["JavaScript", "Web"],
        description: "Ghi chú",
        favorite: false,
        archived: false
      }]
    }, null, 2), "knowledge-vault-template.json", "application/json");
  }

  function init() {
    Object.assign(dom, {
      modal: $("#importModal"),
      open: $("#openImportButton"),
      empty: $("#emptyImportButton"),
      close: $("#closeImportModalButton"),
      cancel: $("#cancelImportButton"),
      drop: $("#importDropzone"),
      file: $("#importFileInput"),
      choose: $("#chooseImportFileButton"),
      strategy: $("#duplicateStrategy"),
      preview: $("#importPreview"),
      summary: $("#importPreviewSummary"),
      body: $("#importPreviewBody"),
      remove: $("#removeImportFileButton"),
      message: $("#importMessage"),
      confirm: $("#confirmImportButton"),
      csv: $("#downloadCsvTemplateButton"),
      json: $("#downloadJsonTemplateButton")
    });

    dom.open.onclick = open;
    dom.empty.onclick = open;
    dom.close.onclick = close;
    dom.cancel.onclick = close;
    dom.choose.onclick = event => {
      event.stopPropagation();
      dom.file.click();
    };
    dom.drop.onclick = event => {
      if (event.target !== dom.choose) dom.file.click();
    };
    dom.file.onchange = event => processFile(event.target.files[0]);
    dom.remove.onclick = reset;
    dom.confirm.onclick = confirmImport;
    dom.csv.onclick = downloadCsvTemplate;
    dom.json.onclick = downloadJsonTemplate;

    ["dragenter", "dragover"].forEach(name => dom.drop.addEventListener(name, event => {
      event.preventDefault();
      dom.drop.classList.add("dragging");
    }));

    ["dragleave", "drop"].forEach(name => dom.drop.addEventListener(name, event => {
      event.preventDefault();
      dom.drop.classList.remove("dragging");
    }));

    dom.drop.addEventListener("drop", event => processFile(event.dataTransfer.files[0]));
    dom.modal.onclick = event => {
      if (event.target === dom.modal) close();
    };

    reset();
  }

  window.KnowledgeVaultImport = Object.freeze({
    open,
    close,
    parseCSV,
    parseJSON,
    validate
  });

  document.readyState === "loading"
    ? document.addEventListener("DOMContentLoaded", init, { once: true })
    : init();
})();
