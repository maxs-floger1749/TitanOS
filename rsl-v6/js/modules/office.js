(function (root) {
  'use strict';

  const STORAGE_KEY = 'titanos.office-universal.v1';
  const MAX_IMPORT_BYTES = 2 * 1024 * 1024;

  function createWorkspace() {
    return { version: 1, document: '', spreadsheet: 'Название,Количество,Примечание\nПример,1,Измените эту строку', notes: '' };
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
        <button type="button" data-action="save">Сохранить</button>
        <button type="button" data-action="open">Открыть файл</button>
        <button type="button" data-action="export">Экспортировать раздел</button>
        <button type="button" data-action="export-all">Экспортировать проект</button>
        <input type="file" data-file hidden accept=".json,.txt,.csv,text/plain,text/csv,application/json">
      </div>
      <label class="office-editor-label" for="office-editor" data-label>Документ</label>
      <textarea id="office-editor" class="office-editor" spellcheck="true" placeholder="Начните вводить текст…"></textarea>
      <footer class="office-foot"><span data-save-status>Изменения сохраняются в этом браузере вручную или автоматически.</span><span>Файлы остаются на вашем устройстве</span></footer>
    `;
    container.appendChild(rootEl);

    const editor = rootEl.querySelector('#office-editor');
    const label = rootEl.querySelector('[data-label]');
    const status = rootEl.querySelector('[data-save-status]');
    const fileInput = rootEl.querySelector('[data-file]');
    let active = 'document';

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
      label.textContent = tab === 'document' ? 'Текстовый документ' : tab === 'spreadsheet' ? 'Таблица в формате CSV' : 'Заметки';
      editor.placeholder = tab === 'spreadsheet' ? 'Заголовок 1,Заголовок 2\nЗначение 1,Значение 2' : 'Начните вводить текст…';
      rootEl.querySelectorAll('[data-tab]').forEach(button => button.setAttribute('aria-selected', String(button.dataset.tab === tab)));
      status.textContent = tab === 'spreadsheet' ? 'CSV: значения разделяются запятыми; кавычки поддерживаются при экспорте без преобразования.' : 'Локальная рабочая область';
      editor.focus();
    }

    rootEl.addEventListener('click', event => {
      const button = event.target.closest('button');
      if (!button || !rootEl.contains(button)) return;
      if (button.dataset.tab) { persist(); switchTab(button.dataset.tab); return; }
      const action = button.dataset.action;
      if (action === 'save') { persist(); return; }
      if (action === 'open') { fileInput.click(); return; }
      if (action === 'export' || action === 'export-all') {
        workspace[active] = editor.value;
        if (action === 'export-all') {
          downloadText('office-universal-project.json', JSON.stringify(workspace, null, 2), 'application/json;charset=utf-8');
        } else {
          const ext = active === 'spreadsheet' ? 'csv' : 'txt';
          downloadText('office-' + active + '.' + ext, editor.value, active === 'spreadsheet' ? 'text/csv;charset=utf-8' : 'text/plain;charset=utf-8');
        }
      }
    });

    editor.addEventListener('input', () => {
      workspace[active] = editor.value;
      try {
        root.localStorage.setItem(STORAGE_KEY, JSON.stringify(workspace));
        status.textContent = 'Автосохранено локально · ' + new Date().toLocaleTimeString();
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
          editor.value = workspace[active];
          label.textContent = active === 'document' ? 'Текстовый документ' : active === 'spreadsheet' ? 'Таблица в формате CSV' : 'Заметки';
          rootEl.querySelectorAll('[data-tab]').forEach(button => button.setAttribute('aria-selected', String(button.dataset.tab === active)));
        } else {
          editor.value = text;
          workspace[active] = text;
        }
        persist();
      } catch (error) {
        status.textContent = 'Не удалось открыть файл: ' + String(error.message || 'неверный формат');
      } finally {
        fileInput.value = '';
      }
    });

    editor.value = workspace.document;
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

  root.OfficeUniversal = Object.freeze({ mount, createWorkspace, parseWorkspace, loadWorkspace });
})(window);
