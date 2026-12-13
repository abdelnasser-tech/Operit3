# Operit Office Document Workspace

A document processing workspace with document conversion and typesetting tools.

## Core tools

### Pandoc, document format conversion

Install:

```bash
apt install pandoc
pandoc --version
```

Common conversions:

```bash
# Markdown to PDF (XeLaTeX engine recommended)
pandoc input.md -o output.pdf --pdf-engine=xelatex

# Markdown to Word
pandoc input.md -o output.docx

# Markdown to HTML
pandoc input.md -o output.html --standalone

# Word to Markdown
pandoc input.docx -o output.md

# HTML to PDF
pandoc input.html -o output.pdf --pdf-engine=xelatex

# Batch convert Markdown to PDF
for f in *.md; do pandoc "$f" -o "${f%.md}.pdf" --pdf-engine=xelatex; done
```

### XeLaTeX, typesetting engine

```bash
apt install texlive-xetex texlive-fonts-recommended
xelatex document.tex
```

Pandoc with XeLaTeX options:

```bash
pandoc input.md -o output.pdf --pdf-engine=xelatex --toc \
  -V geometry:margin=2cm -V fontsize=12pt
```

## Other tools

```bash
# wkhtmltopdf, HTML to PDF
apt install wkhtmltopdf
wkhtmltopdf input.html output.pdf

# LibreOffice, office document processing
apt install libreoffice
libreoffice --headless --convert-to pdf document.docx

# csvkit, CSV data processing
pip install csvkit
csvcut -c 1,3 data.csv > output.csv
```

Search and extract:

```bash
grep -r "keyword" .
rg "keyword" --type md
pdftotext document.pdf output.txt
```

## Recommended workflow

1. Write in Markdown, publish to PDF with Pandoc and XeLaTeX.
2. Convert one source to PDF, DOCX, and HTML as needed.
3. Keep sources in `source/`, outputs in `output/`, templates in `templates/`.

## FAQ

### Customize PDF style

Use a YAML metadata header:

```yaml
---
title: "Document title"
author: "Author name"
geometry: margin=2cm
fontsize: 12pt
---
```

### Batch convert documents

```bash
for file in source/*.md; do
    filename=$(basename "$file" .md)
    pandoc "$file" -o "output/${filename}.pdf" --pdf-engine=xelatex
done
```

## Tips

- Prefer Pandoc with XeLaTeX for high quality PDFs
- Markdown is the best source format: easy to edit and version
- Manage documents with Git (a .gitignore is included)

Happy writing!
