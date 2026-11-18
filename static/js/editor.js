import { state } from './app.js';
import { highlightCode } from './highlight.js';

export function createEditor(initialHTML, pageId = null) {
  const toolbar = document.createElement('div');
  toolbar.className = 'floating-toolbar';

  const root = document.createElement('div');
  root.className = 'editor-content-area';
  root.contentEditable = 'true';
  root.innerHTML = initialHTML || '<p><br></p>';

  // Restore readable placeholders for PDF references saved by the server.
  const restorePDFMarkers = () => {
    const pdfIdPattern =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

    root.querySelectorAll('div[data-pdf-id]').forEach(marker => {
      const pdfId = marker.getAttribute('data-pdf-id');

      if (!pdfId || !pdfIdPattern.test(pdfId)) return;

      marker.contentEditable = 'false';
      marker.style.cssText =
        'padding:16px;margin:12px 0;border:1px solid #d1d5db;' +
        'border-radius:8px;background:#f8fafc;';
      marker.textContent = '📄 PDF-документ';
    });
  };

  restorePDFMarkers();

  const btn = (html, title, fn) => {
    const b = document.createElement('button');
    b.innerHTML = html;
    b.title = title;
    b.addEventListener('click', (e) => { e.preventDefault(); fn(); root.focus(); });
    toolbar.append(b);
    return b;
  };

  const cmd = (c, v = null) => document.execCommand(c, false, v);

  // --- ТЕКСТОВЫЕ КОМАНДЫ ---
  btn('<b>B</b>', 'Полужирный', () => cmd('bold'));
  btn('<i>I</i>', 'Курсив', () => cmd('italic'));
  btn('<u>U</u>', 'Подчёркнутый', () => cmd('underline'));
  
  const hr1 = document.createElement('span');
  hr1.style.cssText = 'width:1px; background:#e5e7eb; margin:0 4px;';
  toolbar.append(hr1);

  btn('H1', 'Заголовок 1', () => cmd('formatBlock', '<h1>'));
  btn('H2', 'Заголовок 2', () => cmd('formatBlock', '<h2>'));
  btn('H3', 'Заголовок 3', () => cmd('formatBlock', '<h3>'));
  
  const hr2 = document.createElement('span');
  hr2.style.cssText = 'width:1px; background:#e5e7eb; margin:0 4px;';
  toolbar.append(hr2);

  btn('≡', 'Маркированный список', () => cmd('insertUnorderedList'));
  btn('1.', 'Нумерованный список', () => cmd('insertOrderedList'));
  btn('❝', 'Цитата', () => cmd('formatBlock', '<blockquote>'));
  btn('🔗', 'Ссылка', () => { const url = prompt('URL:'); if (url) cmd('createLink', url); });
  btn('↩', 'Отменить', () => cmd('undo'));

  const insertCode = () => {
    const lang = prompt('Язык (python, js, sql, html, css):', 'js') || 'js';
    const code = prompt('Вставьте код:');
    if (!code) return;
    const pre = document.createElement('pre');
    pre.setAttribute('data-lang', lang);
    const codeEl = document.createElement('code');
    codeEl.innerHTML = highlightCode(code, lang);
    pre.append(codeEl);
    root.focus();
    const range = window.getSelection().getRangeAt(0);
    range.deleteContents();
    range.insertNode(pre);
    const p = document.createElement('p');
    pre.after(p);
    const r2 = document.createRange();
    r2.setStart(p, 0); r2.collapse(true);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(r2);
  };

  const insertTable = () => {
    const rows = Number(prompt('Число строк:', '3')) || 3;
    const cols = Number(prompt('Число колонок:', '3')) || 3;
    let html = '<table border="1" style="border-collapse:collapse; width:100%; margin-bottom:16px;">';
    for (let i = 0; i < rows; i++) {
      html += '<tr>';
      for (let j = 0; j < cols; j++) html += '<td style="padding:8px;">&nbsp;</td>';
      html += '</tr>';
    }
    html += '</table><p><br></p>';
    document.execCommand('insertHTML', false, html);
  };

  const insertImage = () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.addEventListener('change', () => {
      const file = input.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        const img = document.createElement('img');
        img.src = reader.result;
        img.style.maxWidth = '100%';
        img.style.borderRadius = '8px';
        root.focus();
        const range = window.getSelection().getRangeAt(0);
        range.deleteContents();
        range.insertNode(img);
        const p = document.createElement('p'); img.after(p);
        const r = document.createRange(); r.setStart(p, 0); r.collapse(true);
        const sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(r);
      };
      reader.readAsDataURL(file);
    });
    input.click();
  };

  const insertVideo = () => {
    const MAX_SIZE = 500 * 1024 * 1024;

    // Remember the insertion point before the file picker opens.
    const selection = window.getSelection();
    let savedRange = null;

    if (selection && selection.rangeCount > 0) {
      const candidate = selection.getRangeAt(0);

      if (root.contains(candidate.commonAncestorContainer)) {
        savedRange = candidate.cloneRange();
      }
    }

    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.mp4,.webm,video/mp4,video/webm';

    input.addEventListener('change', () => {
      const file = input.files && input.files[0];
      if (!file) return;

      const extension = file.name.split('.').pop().toLowerCase();

      if (!['mp4', 'webm'].includes(extension)) {
        alert('Поддерживаются только MP4 и WebM.');
        return;
      }

      if (file.size === 0 || file.size > MAX_SIZE) {
        alert('Размер видео должен быть от 1 байта до 500 МБ.');
        return;
      }

      if (!state.csrf) {
        alert('Сессия не готова. Обновите страницу и войдите снова.');
        return;
      }

      const progressWrapper = document.createElement('div');
      progressWrapper.style.cssText =
        'margin:16px 0;padding:16px;background:#f9fafb;' +
        'border-radius:8px;border:1px solid #e5e7eb;';

      const progressText = document.createElement('div');
      progressText.style.cssText =
        'font-size:14px;color:#374151;margin-bottom:8px;';
      progressText.textContent = 'Загрузка видео: 0%';

      const progressBarBg = document.createElement('div');
      progressBarBg.style.cssText =
        'width:100%;height:8px;background:#e5e7eb;' +
        'border-radius:4px;overflow:hidden;';

      const progressBarFill = document.createElement('div');
      progressBarFill.style.cssText =
        'width:0%;height:100%;background:#3b82f6;';

      progressBarBg.appendChild(progressBarFill);
      progressWrapper.appendChild(progressText);
      progressWrapper.appendChild(progressBarBg);
      root.appendChild(progressWrapper);

      const formData = new FormData();
      formData.append('video', file);

      const xhr = new XMLHttpRequest();
      xhr.open('POST', '/api/videos/upload', true);
      xhr.withCredentials = true;
      xhr.setRequestHeader('X-CSRF-Token', state.csrf);

      xhr.upload.onprogress = (event) => {
        if (!event.lengthComputable) return;

        const percent = Math.round(
          event.loaded / event.total * 100
        );

        progressText.textContent = `Загрузка видео: ${percent}%`;
        progressBarFill.style.width = percent + '%';
      };

      xhr.onload = () => {
        if (xhr.status < 200 || xhr.status >= 300) {
          progressWrapper.remove();

          let message = `Ошибка загрузки (HTTP ${xhr.status})`;

          try {
            const error = JSON.parse(xhr.responseText);
            if (error.error) message += ': ' + error.error;
          } catch (_) {}

          alert(message);
          return;
        }

        let data;

        try {
          data = JSON.parse(xhr.responseText);

          if (!data.url ||
              !/^\/api\/videos\/[0-9a-f-]{36}$/i.test(data.url)) {
            throw new Error('Invalid video URL');
          }
        } catch (_) {
          progressWrapper.remove();
          alert('Сервер вернул некорректный ответ.');
          return;
        }

        progressWrapper.remove();

        const video = document.createElement('video');
        video.controls = true;
        video.preload = 'metadata';
        video.src = data.url;
        video.style.maxWidth = '100%';

        const container = document.createElement('div');
        container.appendChild(video);

        const paragraph = document.createElement('p');
        paragraph.appendChild(document.createElement('br'));

        root.focus();

        if (savedRange && root.contains(savedRange.commonAncestorContainer)) {
          savedRange.deleteContents();
          savedRange.insertNode(container);
        } else {
          root.appendChild(container);
        }

        container.after(paragraph);

        const range = document.createRange();
        range.selectNodeContents(paragraph);
        range.collapse(true);

        const currentSelection = window.getSelection();
        currentSelection.removeAllRanges();
        currentSelection.addRange(range);

        root.dispatchEvent(new Event('input', { bubbles: true }));
      };

      xhr.onerror = () => {
        progressWrapper.remove();
        alert('Ошибка сети при загрузке видео.');
      };

      xhr.onabort = () => {
        progressWrapper.remove();
      };

      xhr.send(formData);
    });

    input.click();
  };

  const insertPDF = () => {
    const MAX_SIZE = 50 * 1024 * 1024;
    const selection = window.getSelection();
    let savedRange = null;

    if (selection && selection.rangeCount > 0) {
      const candidate = selection.getRangeAt(0);
      if (root.contains(candidate.commonAncestorContainer)) {
        savedRange = candidate.cloneRange();
      }
    }

    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.pdf,application/pdf';

    input.addEventListener('change', () => {
      const file = input.files && input.files[0];
      if (!file) return;

      if (!file.name.toLowerCase().endsWith('.pdf')) {
        alert('Поддерживаются только PDF-файлы.');
        return;
      }

      if (file.size === 0 || file.size > MAX_SIZE) {
        alert('Размер PDF должен быть от 1 байта до 50 МиБ.');
        return;
      }

      if (!state.csrf) {
        alert('Сессия не готова. Обновите страницу и войдите снова.');
        return;
      }

      const progressWrapper = document.createElement('div');
      progressWrapper.contentEditable = 'false';
      progressWrapper.style.cssText =
        'margin:16px 0;padding:16px;background:#f9fafb;' +
        'border-radius:8px;border:1px solid #e5e7eb;';

      const progressText = document.createElement('div');
      progressText.textContent = 'Загрузка PDF: 0%';
      progressText.style.cssText = 'font-size:14px;margin-bottom:8px;';

      const progressBar = document.createElement('progress');
      progressBar.max = 100;
      progressBar.value = 0;
      progressBar.style.width = '100%';

      progressWrapper.append(progressText, progressBar);
      root.appendChild(progressWrapper);

      const formData = new FormData();
      formData.append('pdf', file);

      const xhr = new XMLHttpRequest();
      xhr.open('POST', '/api/pdfs/upload', true);
      xhr.withCredentials = true;
      xhr.setRequestHeader('X-CSRF-Token', state.csrf);

      xhr.upload.onprogress = (event) => {
        if (!event.lengthComputable) return;
        const percent = Math.round(event.loaded / event.total * 100);
        progressText.textContent = `Загрузка PDF: ${percent}%`;
        progressBar.value = percent;
      };

      xhr.onload = () => {
        if (xhr.status < 200 || xhr.status >= 300) {
          progressWrapper.remove();
          let message = `Ошибка загрузки PDF (HTTP ${xhr.status})`;
          try {
            const error = JSON.parse(xhr.responseText);
            if (error.error) message += ': ' + error.error;
          } catch (_) {}
          alert(message);
          return;
        }

        let data;
        try {
          data = JSON.parse(xhr.responseText);
          if (!data.id ||
              !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(data.id) ||
              data.url !== `/api/pdfs/${data.id}`) {
            throw new Error('Invalid PDF response');
          }
        } catch (_) {
          progressWrapper.remove();
          alert('Сервер вернул некорректный ответ PDF.');
          return;
        }

        progressWrapper.remove();

        const marker = document.createElement('div');
        marker.setAttribute('data-pdf-id', data.id.toLowerCase());
        marker.contentEditable = 'false';
        marker.style.cssText =
          'padding:16px;margin:12px 0;border:1px solid #d1d5db;' +
          'border-radius:8px;background:#f8fafc;';
        marker.textContent = `📄 PDF: ${data.filename || file.name}`;

        const paragraph = document.createElement('p');
        paragraph.appendChild(document.createElement('br'));

        root.focus();
        if (savedRange && root.contains(savedRange.commonAncestorContainer)) {
          savedRange.deleteContents();
          savedRange.insertNode(marker);
        } else {
          root.appendChild(marker);
        }
        marker.after(paragraph);

        const range = document.createRange();
        range.selectNodeContents(paragraph);
        range.collapse(true);
        const currentSelection = window.getSelection();
        currentSelection.removeAllRanges();
        currentSelection.addRange(range);

        root.dispatchEvent(new Event('input', { bubbles: true }));
      };

      xhr.onerror = () => {
        progressWrapper.remove();
        alert('Ошибка сети при загрузке PDF.');
      };

      xhr.onabort = () => progressWrapper.remove();
      xhr.send(formData);
    });

    input.click();
  };

  // Media uploads are disabled until encrypted v4 attachment storage is implemented.
  btn('</>', 'Блок кода', insertCode);

  return {
    toolbar,
    root,
    insertImage,
    insertTable,
    insertCode,
    insertVideo,
    insertPDF,
    getHTML() {
      root.querySelectorAll('pre[data-lang]').forEach(pre => {
        if (!pre.querySelector('code')) {
          const code = document.createElement('code');
          code.textContent = pre.textContent;
          pre.textContent = '';
          pre.append(code);
        }
      });
      const copy = root.cloneNode(true);
      const pdfIdPattern =
        /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

      copy.querySelectorAll('div[data-pdf-id]').forEach(marker => {
        const pdfId = marker.getAttribute('data-pdf-id');
        if (!pdfId || !pdfIdPattern.test(pdfId)) return;

        const cleanMarker = document.createElement('div');
        cleanMarker.setAttribute('data-pdf-id', pdfId.toLowerCase());
        marker.replaceWith(cleanMarker);
      });

      return copy.innerHTML;
    },
    setHTML(html) {
      root.innerHTML = html;
      restorePDFMarkers();
    },
  };
}
