"""Plain text from an uploaded PDF or Word file, for importing test questions."""
import io
import re
import zipfile
import xml.etree.ElementTree as ET
from collections import Counter

import fitz  # PyMuPDF

MAX_PDF_PAGES = 300
MAX_DOCX_XML_BYTES = 50 * 1024 * 1024
_W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"


def _docx_text(data: bytes) -> str:
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as archive:
            if archive.getinfo("word/document.xml").file_size > MAX_DOCX_XML_BYTES:
                raise ValueError("This Word file is too large")
            root = ET.fromstring(archive.read("word/document.xml"))
    except (zipfile.BadZipFile, KeyError, ET.ParseError):
        raise ValueError("This Word file couldn't be read")

    breaks = {f"{_W}br": "\n", f"{_W}cr": "\n", f"{_W}tab": "\t"}
    return "\n".join(
        "".join(
            (node.text or "") if node.tag == f"{_W}t" else breaks.get(node.tag, "")
            for node in paragraph.iter()
        )
        for paragraph in root.iter(f"{_W}p")
    )


def _pdf_text(data: bytes) -> str:
    try:
        document = fitz.open(stream=data, filetype="pdf")
    except Exception:
        raise ValueError("This PDF couldn't be read")

    with document:
        if document.needs_pass:
            raise ValueError("This PDF is password-protected — remove the password and try again")
        if len(document) > MAX_PDF_PAGES:
            raise ValueError(f"This PDF is too long (over {MAX_PDF_PAGES} pages)")

        # (page, in the top/bottom margin?, text) for every line
        lines = []
        for number, page in enumerate(document):
            height = page.rect.height
            for _, top, _, bottom, text, _, kind in page.get_text("blocks"):
                if kind == 0:
                    in_margin = bottom < height * 0.12 or top > height * 0.88
                    lines += [(number, in_margin, line) for line in text.splitlines()]
        page_count = len(document)

    # Headers, footers and page numbers repeat in the margins of most pages;
    # left in, they would end up inside a question that spans two pages.
    def shape(line):
        return re.sub(r"\d+", "#", line.strip())

    pages_with = Counter(s for _, s in {(n, shape(line)) for n, margin, line in lines if margin})
    repeated = {s for s, count in pages_with.items() if count >= max(2, page_count / 3)}
    return "\n".join(line for _, margin, line in lines if not (margin and shape(line) in repeated))


def extract_text(filename: str, data: bytes) -> str:
    """Raises ValueError with a message for the user if there's nothing to read."""
    name = (filename or "").lower()
    if name.endswith(".pdf"):
        text = _pdf_text(data)
    elif name.endswith(".docx"):
        text = _docx_text(data)
    else:
        raise ValueError("Choose a PDF, Word (.docx) or text file")
    if not text.strip():
        raise ValueError("No text found — this looks like a scan or photo. Use the original PDF or Word file")
    return text
