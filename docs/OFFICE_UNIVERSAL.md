# Office Universal

Office Universal is a lightweight, local-first workspace inside TitanOS.

## Included in this first version

- **Document** — write and edit plain-text documents.
- **CSV editor** — edit CSV text and import/export `.csv` files. The parser handles quoted commas, escaped quotes, embedded line breaks, CRLF/LF records, and empty cells; malformed quote placement is reported while editing.
- **Notes** — keep a separate scratchpad.
- **Local autosave** — stores the current workspace in this browser's `localStorage`.
- **Project backup** — export/import a versioned JSON workspace file.
- **Section export** — export the current document or notes as `.txt`, or the table as `.csv`.

## How to use

1. Open TitanOS and select **Офис** in the top navigation.
2. Select Документ, Таблица CSV, or Заметки.
3. Edit the text area. Changes are saved locally in the current browser.
4. Use **Экспортировать проект** to create a portable JSON backup.
5. Use **Открыть файл** to restore a JSON backup, or import a TXT/CSV file into the selected section.

## Privacy and offline behavior

The Office Universal module itself uses local JavaScript and CSS, browser storage, and browser file APIs. It does not call a server, CDN, or cloud API. Imported files are limited to 2 MiB. Browser storage can be cleared by the user or browser, so export backups for important work.

The surrounding TitanOS page still references a remote Font Awesome stylesheet for icons. The office controls remain text-labelled, but a completely network-independent TitanOS launch is not yet guaranteed until all remaining external assets are removed or vendored.

## Compatibility limits

This initial release is not a full Microsoft Office or LibreOffice replacement. It edits plain text and CSV text; the CSV editor is not yet a spreadsheet grid and does not provide formulas or charts. It does not support native DOCX/XLSX formatting, macros, or embedded media. Rich document layout and spreadsheet formulas are planned separately and must be implemented and tested before being advertised as supported.

The editor does not provide encryption. Do not treat browser localStorage as secure storage for confidential documents, especially on shared devices.
