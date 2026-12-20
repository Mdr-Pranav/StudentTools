// PDF combiner (runs entirely in the browser with pdf-lib).
(function () {
    'use strict';

    let downloadUrl = null;

    function formatSize(bytes) {
        if (bytes < 1024) return bytes + ' B';
        if (bytes < 1024 * 1024) return Math.round(bytes / 1024) + ' KB';
        return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
    }

    function cleanFileName(name) {
        const cleaned = name.trim().replace(/\.pdf$/i, '').replace(/[\\/:*?"<>|]+/g, '-').slice(0, 120);
        return cleaned || 'merged';
    }

    document.addEventListener('DOMContentLoaded', function () {
        const form = document.getElementById('pdfForm');
        const input = document.getElementById('fileInput');
        const list = document.getElementById('fileList');
        const nameInput = document.getElementById('fileName');
        const button = document.getElementById('combineBtn');
        const output = document.getElementById('output');

        function renderList() {
            list.textContent = '';
            Array.prototype.forEach.call(input.files, function (file) {
                const li = document.createElement('li');
                const name = document.createElement('span');
                name.className = 'name';
                name.textContent = file.name;
                const size = document.createElement('span');
                size.className = 'size';
                size.textContent = formatSize(file.size);
                li.append(name, size);
                list.appendChild(li);
            });
        }

        input.addEventListener('change', function () {
            ST.setFieldError(input, '');
            renderList();
            ST.showResult(output, 'empty', null, null, 'Your combined file will appear here.');
        });

        function setBusy(busy) {
            button.disabled = busy;
            button.textContent = busy ? 'Combining…' : 'Combine PDFs';
            form.setAttribute('aria-busy', busy ? 'true' : 'false');
        }

        form.addEventListener('submit', async function (e) {
            e.preventDefault();
            const files = Array.prototype.slice.call(input.files);

            if (files.length < 2) {
                ST.setFieldError(input, files.length === 0 ? 'Choose at least two PDF files.' : 'Choose one more PDF to combine.');
                input.focus();
                return;
            }
            ST.setFieldError(input, '');

            if (typeof PDFLib === 'undefined') {
                ST.showResult(output, 'error', null, 'The PDF tool didn’t load',
                    'Check your internet connection, then reload the page.');
                return;
            }

            setBusy(true);
            ST.showResult(output, 'empty', null, null, 'Combining ' + files.length + ' files…');

            const fileName = cleanFileName(nameInput.value) + '.pdf';
            let current = null;

            try {
                const merged = await PDFLib.PDFDocument.create();
                let pages = 0;
                for (const file of files) {
                    current = file.name;
                    const bytes = await file.arrayBuffer();
                    const doc = await PDFLib.PDFDocument.load(bytes);
                    const copied = await merged.copyPages(doc, doc.getPageIndices());
                    copied.forEach(function (p) { merged.addPage(p); });
                    pages += copied.length;
                }
                current = null;

                const data = await merged.save();
                if (downloadUrl) URL.revokeObjectURL(downloadUrl);
                downloadUrl = URL.createObjectURL(new Blob([data], { type: 'application/pdf' }));

                ST.showResult(output, 'ok', null, 'Your PDF is ready',
                    files.length + ' files, ' + pages + (pages === 1 ? ' page' : ' pages') + ', ' + formatSize(data.byteLength) + '.');
                const link = document.createElement('a');
                link.href = downloadUrl;
                link.download = fileName;
                link.className = 'btn btn-primary';
                link.style.marginTop = '12px';
                link.textContent = 'Download ' + fileName;
                output.appendChild(link);
            } catch (err) {
                ST.showResult(output, 'error', null,
                    current ? 'Couldn’t read “' + current + '”' : 'Couldn’t combine the files',
                    current ? 'It may be password-protected or damaged. Remove it and try again.' : 'Try again, or combine fewer files at a time.');
            } finally {
                setBusy(false);
            }
        });
    });
})();
