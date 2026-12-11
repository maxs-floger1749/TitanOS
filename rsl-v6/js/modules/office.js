(function (root) {
  'use strict';

  const STORAGE_KEY = 'titanos.office-universal.v1';
  const MAX_IMPORT_BYTES = 2 * 1024 * 1024;

  function createWorkspace() {
    return { version: 1, document: '', spreadsheet: 'Название,Количество,Примечание\nПример,1,Измените эту строку', notes: '' };
  }

  function createHistory(initialValue, limit = 100) {
    if (!Number.isInteger(limit) || limit < 2 || limit > 500) throw new TypeError('History limit must be an integer from 2 to 500.');
    let entries = [String(initialValue ?? '')];
    let index = 0;
    return Object.freeze({
      push(value) {
        const next = String(value ?? '');
        if (entries[index] === next) return;
        entries = entries.slice(0, index + 1);
        entries.push(next);
        if (entries.length > limit) entries.shift();
        index = entries.length - 1;
      },
      undo() { if (index > 0) index -= 1; return entries[index]; },
      redo() { if (index < entries.length - 1) index += 1; return entries[index]; },
      canUndo() { return index > 0; },
      canRedo() { return index < entries.length - 1; }
    });
  }

  function parseCSV(input) {
    if (typeof input !== 'string') throw new TypeError('CSV должен быть текстом.');
    if (input.length === 0) return [];
    const rows = [];
    let row = [];
    let field = '';
    let quoted = false;
    let closedQuote = false;
    let endedRecord = false;

    for (let i = 0; i < input.length; i += 1) {
      const char = input[i];
      if (quoted) {
        if (char === '"') {
          if (input[i + 1] === '"') { field += '"'; i += 1; }
          else { quoted = false; closedQuote = true; }
        } else field += char;
        continue;
      }
      if (closedQuote && char !== ',' && char !== '\r' && char !== '\n') {
        throw new Error('Недопустимый символ после закрывающей кавычки CSV.');
      }
      if (char === '"' && field === '' && !closedQuote) {
        quoted = true;
        endedRecord = false;
      } else if (char === '"') {
        throw new Error('Кавычка внутри неэкранированного поля CSV.');
      } else if (char === ',') {
        row.push(field);
        field = '';
        closedQuote = false;
        endedRecord = false;
      } else if (char === '\r' || char === '\n') {
        if (char === '\r' && input[i + 1] === '\n') i += 1;
        row.push(field);
        rows.push(row);
        row = [];
        field = '';
        closedQuote = false;
        endedRecord = true;
      } else {
        field += char;
        endedRecord = false;
      }
    }
    if (quoted) throw new Error('Незакрытая кавычка в CSV.');
    if (!endedRecord || row.length || field !== '' || closedQuote) {
      row.push(field);
      rows.push(row);
    }
    return rows;
  }

  function serializeCSV(rows) {
    if (!Array.isArray(rows)) throw new TypeError('Табличные данные должны быть массивом строк.');
    return rows.map(row => {
      if (!Array.isArray(row)) throw new TypeError('Каждая строка CSV должна быть массивом ячеек.');
      return row.map(value => {
        const cell = String(value ?? '');
        return /[",\r\n]/.test(cell) || /^\s|\s$/.test(cell)
          ? '"' + cell.replace(/"/g, '""') + '"'
          : cell;
      }).join(',');
    }).join('\r\n');
  }

  function parseWorkspace(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value) || value.version !== 1) {
      throw new Error('Неподдерживаемый формат офисного файла.');
    }
    for (const key of ['document', 'spreadsheet', 'notes']) {
      if (typeof value[key] !== 'string') throw new Error('Повреждённые данные: ' + key);
      if (value[key].length > MAX_IMPORT_BYTES) throw new Error('Слишком большой раздел: ' + key);
    }
    return { version: 1, document: value.document, spreadsheet: value.spreadsheet, notes: value.notes };
  }

  function escapeHTML(value) {
    return String(value ?? '').replace(/[&<>\"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '\"': '&quot;', "'": '&#39;' })[char]);
  }

  function createDocumentHTML(text) {
    return '<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Документ TitanOS</title><style>body{max-width:850px;margin:48px auto;padding:0 28px;font:16px/1.65 Arial,sans-serif;color:#202124}main{white-space:pre-wrap;overflow-wrap:anywhere}@media print{body{margin:0;max-width:none}}</style></head><body><main>' + escapeHTML(text) + '</main></body></html>';
  }

  function downloadText(name, content, type) {
    const blob = new Blob([content], { type: type || 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    link.hidden = true;
    document.body.appendChild(link);
    link.click();
    link.remove();
    // Keep the object URL alive briefly so browsers can start the download.
    root.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function mount(container) {
    if (!container) throw new Error('Не найден контейнер Office Universal.');
    const workspace = loadWorkspace();
    container.replaceChildren();
    const rootEl = document.createElement('section');
    rootEl.className = 'office-universal';
    rootEl.innerHTML = `
      <header class="office-head">
        <div><p class="office-kicker">TITANOS · ЛОКАЛЬНЫЙ ОФИС</p><h2>Office Universal</h2><p>Документы, таблицы и заметки — прямо в браузере, без аккаунта и облака.</p></div>
        <span class="office-local-status" role="status">Локальный режим</span>
      </header>
      <nav class="office-tabs" aria-label="Разделы офиса">
        <button type="button" data-tab="document" aria-selected="true">Документ</button>
        <button type="button" data-tab="spreadsheet" aria-selected="false">Таблица CSV</button>
        <button type="button" data-tab="notes" aria-selected="false">Заметки</button>
      </nav>
      <div class="office-toolbar">
        <button type="button" data-action="undo" disabled>Отменить</button>
        <button type="button" data-action="redo" disabled>Повторить</button>
        <button type="button" data-action="save">Сохранить</button>
        <button type="button" data-action="open">Открыть файл</button>
        <button type="button" data-action="export">Экспортировать раздел</button>
        <button type="button" data-action="print">Печать / PDF</button>
        <button type="button" data-action="find">Найти / заменить</button>
        <button type="button" data-action="add-row" data-grid-action hidden>＋ Строка</button>
        <button type="button" data-action="add-column" data-grid-action hidden>＋ Столбец</button>
        <button type="button" data-action="export-all">Экспортировать проект</button>
        <input type="file" data-file hidden accept=".json,.txt,.csv,.html,text/plain,text/csv,text/html,application/json">
      </div>
      <div class="office-find" data-find hidden style="display:flex;gap:8px;flex-wrap:wrap;margin:12px 0">
        <input type="search" data-find-query placeholder="Найти текст" aria-label="Найти текст">
        <input type="text" data-replace-value placeholder="Заменить на" aria-label="Заменить на">
        <button type="button" data-action="find-next">Найти далее</button>
        <button type="button" data-action="replace-all">Заменить всё</button>
        <span data-find-status role="status"></span>
      </div>
      <label class="office-editor-label" for="office-editor" data-label>Документ</label>
      <textarea id="office-editor" class="office-editor" spellcheck="true" placeholder="Начните вводить текст…"></textarea>
      <div class="office-grid" data-grid hidden role="region" aria-label="Редактируемая таблица CSV"></div>
      <footer class="office-foot"><span data-save-status>Изменения сохраняются в этом браузере вручную или автоматически.</span><span data-count>0 слов · 0 символов</span><span>Файлы остаются на вашем устройстве</span></footer>
    `;
    container.appendChild(rootEl);

    const editor = rootEl.querySelector('#office-editor');
    const grid = rootEl.querySelector('[data-grid]');
    const label = rootEl.querySelector('[data-label]');
    const status = rootEl.querySelector('[data-save-status]');
    const fileInput = rootEl.querySelector('[data-file]');
    const findPanel = rootEl.querySelector('[data-find]');
    const findQuery = rootEl.querySelector('[data-find-query]');
    const replaceValue = rootEl.querySelector('[data-replace-value]');
    const findStatus = rootEl.querySelector('[data-find-status]');
    const countStatus = rootEl.querySelector('[data-count]');
    let lastFindIndex = -1;
    function spreadsheetRows() {
      let rows = parseCSV(editor.value);
      if (!rows.length) rows = [['']];
      const width = Math.max(1, ...rows.map(row => row.length));
      return rows.map(row => Array.from({ length: width }, (_, index) => row[index] ?? ''));
    }
    function renderSpreadsheet() {
      const rows = spreadsheetRows();
      grid.replaceChildren();
      const table = document.createElement('table');
      table.className = 'office-grid-table';
      const body = document.createElement('tbody');
      rows.forEach((row, rowIndex) => {
        const tr = document.createElement('tr');
        row.forEach((value, colIndex) => {
          const cell = document.createElement(rowIndex === 0 ? 'th' : 'td');
          const input = document.createElement('input');
          input.type = 'text'; input.value = value;
          input.setAttribute('aria-label', 'Строка ' + (rowIndex + 1) + ', столбец ' + (colIndex + 1));
          input.dataset.row = String(rowIndex); input.dataset.col = String(colIndex);
          cell.appendChild(input); tr.appendChild(cell);
        });
        body.appendChild(tr);
      });
      table.appendChild(body); grid.appendChild(table);
      rootEl.querySelectorAll('[data-grid-action]').forEach(button => { button.hidden = active !== 'spreadsheet'; });
      editor.hidden = active === 'spreadsheet'; grid.hidden = active !== 'spreadsheet';
    }
    function commitGridChange() {
      const rows = spreadsheetRows();
      grid.querySelectorAll('input[data-row]').forEach(input => { rows[Number(input.dataset.row)][Number(input.dataset.col)] = input.value; });
      editor.value = serializeCSV(rows); workspace.spreadsheet = editor.value;
      histories.spreadsheet.push(editor.value); updateCount(); refreshHistoryControls();
      try { root.localStorage.setItem(STORAGE_KEY, JSON.stringify(workspace)); status.textContent = 'Таблица сохранена локально · ' + rows.length + ' строк'; }
      catch (_) { status.textContent = 'Не удалось сохранить таблицу. Экспортируйте проект.'; }
    }
    grid.addEventListener('change', event => { if (event.target.matches('input[data-row]')) commitGridChange(); });

    function updateCount() {
      const text = editor.value.trim();
      const words = text ? (text.match(/[^\s]+/g) || []).length : 0;
      countStatus.textContent = words + ' слов · ' + editor.value.length + ' символов';
    }
    let active = 'document';
    const histories = { document: createHistory(workspace.document), spreadsheet: createHistory(workspace.spreadsheet), notes: createHistory(workspace.notes) };

    function refreshHistoryControls() {
      rootEl.querySelector('[data-action=\"undo\"]').disabled = !histories[active].canUndo();
      rootEl.querySelector('[data-action=\"redo\"]').disabled = !histories[active].canRedo();
    }

    function applyHistory(direction) {
      editor.value = histories[active][direction]();
      updateCount();
      workspace[active] = editor.value;
      persist();
      refreshHistoryControls();
    }

    function persist() {
      workspace[active] = editor.value;
      try {
        root.localStorage.setItem(STORAGE_KEY, JSON.stringify(workspace));
        status.textContent = 'Сохранено локально · ' + new Date().toLocaleTimeString();
      } catch (error) {
        status.textContent = 'Не удалось сохранить: хранилище браузера недоступно или заполнено.';
      }
    }

    function switchTab(tab) {
      if (!['document', 'spreadsheet', 'notes'].includes(tab)) return;
      workspace[active] = editor.value;
      active = tab;
      editor.value = workspace[active];
      updateCount();
      renderSpreadsheet();
      label.textContent = tab === 'document' ? 'Текстовый документ' : tab === 'spreadsheet' ? 'Таблица в формате CSV' : 'Заметки';
      editor.placeholder = tab === 'spreadsheet' ? 'Заголовок 1,Заголовок 2\nЗначение 1,Значение 2' : 'Начните вводить текст…';
      rootEl.querySelectorAll('[data-tab]').forEach(button => button.setAttribute('aria-selected', String(button.dataset.tab === tab)));
      status.textContent = tab === 'spreadsheet' ? 'CSV: значения разделяются запятыми; кавычки поддерживаются при экспорте без преобразования.' : 'Локальная рабочая область';
      refreshHistoryControls();
      editor.focus();
    }

    rootEl.addEventListener('click', event => {
      const button = event.target.closest('button');
      if (!button || !rootEl.contains(button)) return;
      if (button.dataset.tab) { persist(); switchTab(button.dataset.tab); return; }
      const action = button.dataset.action;
      if (action === 'undo') { applyHistory('undo'); return; }
      if (action === 'redo') { applyHistory('redo'); return; }
      if (action === 'save') { persist(); return; }
      if (action === 'open') { fileInput.click(); return; }
      if (action === 'print') { root.print(); return; }
      if (action === 'add-row' || action === 'add-column') {
        const rows = spreadsheetRows();
        if (action === 'add-row') rows.push(Array(rows[0].length).fill(''));
        else rows.forEach(row => row.push(''));
        editor.value = serializeCSV(rows); workspace.spreadsheet = editor.value;
        histories.spreadsheet.push(editor.value); renderSpreadsheet(); refreshHistoryControls(); persist();
        return;
      }
      if (action === 'find') {
        findPanel.hidden = !findPanel.hidden;
        findPanel.style.display = findPanel.hidden ? 'none' : 'flex';
        if (!findPanel.hidden) findQuery.focus();
        return;
      }
      if (action === 'find-next') {
        const query = findQuery.value;
        if (!query) { findStatus.textContent = 'Введите текст для поиска.'; return; }
        const start = Math.max(0, lastFindIndex + 1);
        let index = editor.value.toLocaleLowerCase().indexOf(query.toLocaleLowerCase(), start);
        if (index < 0 && start > 0) index = editor.value.toLocaleLowerCase().indexOf(query.toLocaleLowerCase());
        if (index < 0) { findStatus.textContent = 'Совпадений больше нет.'; return; }
        editor.focus();
        editor.setSelectionRange(index, index + query.length);
        lastFindIndex = index;
        findStatus.textContent = 'Найдено: позиция ' + (index + 1);
        return;
      }
      if (action === 'replace-all') {
        const query = findQuery.value;
        if (!query) { findStatus.textContent = 'Введите текст для поиска.'; return; }
        const source = editor.value;
        const lowerSource = source.toLocaleLowerCase();
        const lowerQuery = query.toLocaleLowerCase();
        const pieces = [];
        let cursor = 0, index = lowerSource.indexOf(lowerQuery, 0), replaced = 0;
        while (index >= 0) {
          pieces.push(source.slice(cursor, index), replaceValue.value);
          cursor = index + query.length;
          replaced += 1;
          index = lowerSource.indexOf(lowerQuery, cursor);
        }
        if (!replaced) { findStatus.textContent = 'Совпадений не найдено.'; return; }
        pieces.push(source.slice(cursor));
        editor.value = pieces.join('');
        workspace[active] = editor.value;
        histories[active].push(editor.value);
        persist();
        refreshHistoryControls();
        updateCount();
        findStatus.textContent = 'Заменено: ' + replaced;
        lastFindIndex = -1;
        return;
      }
      if (action === 'export' || action === 'export-all') {
        workspace[active] = editor.value;
        if (action === 'export-all') {
          downloadText('office-universal-project.json', JSON.stringify(workspace, null, 2), 'application/json;charset=utf-8');
        } else {
          const isDocument = active === 'document';
          const ext = active === 'spreadsheet' ? 'csv' : isDocument ? 'html' : 'txt';
          const body = isDocument ? createDocumentHTML(editor.value) : editor.value;
          const mime = active === 'spreadsheet' ? 'text/csv;charset=utf-8' : isDocument ? 'text/html;charset=utf-8' : 'text/plain;charset=utf-8';
          downloadText('office-' + active + '.' + ext, body, mime);
        }
      }
    });

    editor.addEventListener('input', () => {
      updateCount();
      workspace[active] = editor.value;
      histories[active].push(editor.value);
      refreshHistoryControls();
      try {
        root.localStorage.setItem(STORAGE_KEY, JSON.stringify(workspace));
        if (active === 'spreadsheet') {
          try {
            const rows = parseCSV(editor.value);
            status.textContent = 'CSV корректен · ' + rows.length + ' строк · автосохранено локально';
          } catch (error) {
            status.textContent = 'Ошибка CSV: ' + String(error.message || 'неверный формат') + ' · данные сохранены';
          }
        } else {
          status.textContent = 'Автосохранено локально · ' + new Date().toLocaleTimeString();
        }
      } catch (error) {
        status.textContent = 'Автосохранение недоступно. Используйте экспорт проекта.';
      }
    });

    fileInput.addEventListener('change', async () => {
      const file = fileInput.files && fileInput.files[0];
      if (!file) return;
      if (file.size > MAX_IMPORT_BYTES) { status.textContent = 'Файл превышает лимит 2 МБ.'; fileInput.value = ''; return; }
      try {
        const text = await file.text();
        if (file.name.toLowerCase().endsWith('.json')) {
          const imported = parseWorkspace(JSON.parse(text));
          Object.assign(workspace, imported);
          histories.document = createHistory(workspace.document);
          histories.spreadsheet = createHistory(workspace.spreadsheet);
          histories.notes = createHistory(workspace.notes);
          editor.value = workspace[active];
          updateCount();
          renderSpreadsheet();
          label.textContent = active === 'document' ? 'Текстовый документ' : active === 'spreadsheet' ? 'Таблица в формате CSV' : 'Заметки';
          rootEl.querySelectorAll('[data-tab]').forEach(button => button.setAttribute('aria-selected', String(button.dataset.tab === active)));
        } else {
          const importedText = file.name.toLowerCase().endsWith('.html')
            ? new DOMParser().parseFromString(text, 'text/html').body.textContent
            : text;
          editor.value = importedText;
          updateCount();
          if (active === 'spreadsheet') renderSpreadsheet();
          workspace[active] = importedText;
          histories[active].push(importedText);
        }
        refreshHistoryControls();
        persist();
      } catch (error) {
        status.textContent = 'Не удалось открыть файл: ' + String(error.message || 'неверный формат');
      } finally {
        fileInput.value = '';
      }
    });

    editor.value = workspace.document;
    updateCount();
    renderSpreadsheet();
    return { getWorkspace: () => ({ ...workspace, [active]: editor.value }), switchTab, save: persist };
  }

  function loadWorkspace() {
    try {
      const raw = root.localStorage.getItem(STORAGE_KEY);
      return raw ? parseWorkspace(JSON.parse(raw)) : createWorkspace();
    } catch (error) {
      return createWorkspace();
    }
  }

  root.OfficeUniversal = Object.freeze({ mount, createWorkspace, createHistory, parseWorkspace, parseCSV, serializeCSV, createDocumentHTML, escapeHTML, loadWorkspace });
})(window);
